<script setup lang="ts">
import { lastAssistantMessageIsCompleteWithApprovalResponses } from 'ai'
import type { FileUIPart } from 'ai'
import type { PromptInputSubmitEvent } from 'vite-hub/ui'

import 'vite-hub/ui/styles.css'

const input = ref('')
const files = ref<ReadonlyArray<FileUIPart>>([])
const chatId = ref(crypto.randomUUID())
const agent = useAgent('assistant')
const {
    messages,
    status,
    error,
    sendMessage,
    regenerate,
    stop,
    clearError,
    addToolApprovalResponse,
} = useChat(agent, () => ({
    id: chatId.value,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
}))
const decidedApprovals = reactive(new Set<string>())

function extractApprovalId(part: unknown): string | undefined {
    const id = (part as { approval?: { id?: unknown } } | null)?.approval?.id
    return typeof id === 'string' && id ? id : undefined
}

async function respondToToolApproval(part: unknown, approved: boolean) {
    const approvalId = extractApprovalId(part)
    if (!approvalId || decidedApprovals.has(approvalId)) return

    decidedApprovals.add(approvalId)
    try {
        await addToolApprovalResponse({ id: approvalId, approved })
    } catch (error_) {
        decidedApprovals.delete(approvalId)
        toastAdminError(error_, 'Could not submit tool approval.')
    }
}

function isApprovalDecided(part: unknown): boolean {
    const approvalId = extractApprovalId(part)
    return !approvalId || decidedApprovals.has(approvalId)
}

const busy = computed(() => status.value === 'submitted' || status.value === 'streaming')

const handleSubmit = async (payload: PromptInputSubmitEvent) => {
    const text = payload.text.trim()
    const rawFiles = payload.files
    if (!text && rawFiles.length === 0) return

    let preparedFiles: Array<FileUIPart> | undefined
    if (rawFiles.length > 0) {
        const prepared = await prepareAssistantFiles(rawFiles)
        if (!prepared.ok) {
            toastAdminError(prepared.error, 'Attached files are too large.')
            return
        }
        preparedFiles = prepared.files
    }

    clearError()
    input.value = ''
    files.value = []

    if (text && preparedFiles?.length) await sendMessage({ text, files: preparedFiles })
    else if (text) await sendMessage({ text })
    else if (preparedFiles?.length) await sendMessage({ files: preparedFiles })
}

watch(error, (currentError) => {
    if (!currentError) return
    toastAdminError(currentError, 'Assistant request failed.')
    clearError()
})

const resetConversation = async () => {
    await stop()
    clearError()
    decidedApprovals.clear()
    files.value = []
    input.value = ''
    chatId.value = crypto.randomUUID()
}

useHead({ title: 'Assistant' })
</script>

<template>
    <UDashboardPanel
        id="assistant"
        :ui="{
            root: 'h-full min-h-0',
            body: 'flex flex-col gap-4 p-4 sm:p-6 min-h-0 flex-1 overflow-hidden',
        }"
    >
        <template #header>
            <UDashboardNavbar title="Editorial Assistant" icon="mingcute:sparkles-2-fill">
                <template #right>
                    <UButton
                        label="Clear chat"
                        icon="mingcute:delete-2-line"
                        variant="outline"
                        color="neutral"
                        size="sm"
                        :disabled="busy || messages.length === 0"
                        @click="resetConversation"
                    />
                </template>
            </UDashboardNavbar>
        </template>

        <template #body>
            <div
                class="border-default flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border p-4"
            >
                <div
                    v-if="messages.length === 0"
                    class="mx-auto flex min-h-full w-full max-w-sm flex-1 flex-col items-center justify-center gap-3 overflow-y-auto py-8 text-center"
                >
                    <AdminHairlineFigure
                        kind="riffle"
                        label="Editorial assistant ready"
                        class="max-w-xs"
                    />
                    <p class="text-muted text-sm">
                        Ask agent to inspect collections, draft posts, or prepare updates.
                    </p>
                </div>
                <Chat v-else :messages="messages" :status="status" class="min-h-0 flex-1">
                    <template #tool="step">
                        <div
                            v-if="step.status === 'waiting' && extractApprovalId(step.part)"
                            role="group"
                            :aria-label="`Tool approval for ${step.title}`"
                            class="border-default bg-elevated my-1.5 flex flex-col gap-3 rounded-lg border p-3 text-sm"
                        >
                            <div class="flex items-center justify-between gap-2">
                                <span class="text-highlighted font-medium">{{ step.title }}</span>
                                <UBadge label="Needs approval" color="warning" variant="subtle" />
                            </div>
                            <div
                                v-for="(val, idx) in step.values"
                                :key="`${step.id}-val-${idx}`"
                                class="flex flex-col gap-1"
                            >
                                <span class="text-muted text-xs font-medium">{{ val.label }}</span>
                                <pre
                                    class="border-default bg-default text-default overflow-x-auto rounded border p-2 font-mono text-xs"
                                ><code>{{ val.text }}</code></pre>
                            </div>
                            <div class="flex flex-wrap items-center justify-end gap-2">
                                <UButton
                                    label="Deny"
                                    variant="outline"
                                    color="neutral"
                                    size="xs"
                                    :disabled="busy || isApprovalDecided(step.part)"
                                    @click="respondToToolApproval(step.part, false)"
                                />
                                <UButton
                                    label="Approve"
                                    color="primary"
                                    size="xs"
                                    :disabled="busy || isApprovalDecided(step.part)"
                                    @click="respondToToolApproval(step.part, true)"
                                />
                            </div>
                        </div>
                    </template>
                </Chat>
            </div>

            <PromptInput
                v-model="input"
                v-model:files="files"
                :status="status"
                placeholder="Ask the editorial assistant…"
                @submit="handleSubmit"
                @stop="stop"
                @retry="regenerate()"
            />
        </template>
    </UDashboardPanel>
</template>
