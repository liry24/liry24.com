import { submitForm } from 'vite-hub/forms/client'
import type { FormSubmitError } from 'vite-hub/forms/client'
import { z } from 'zod'

/** The values of the `post` form (`server/forms/post.ts`). */
export type PostDraftValues = {
    id?: string
    leaseSession?: string
    data: Omit<PostData, 'slug' | 'plainTitle' | 'gameMentions' | 'generateSlugOnPublish'> & {
        slug?: string
    }
    body: string
    mentionedGames?: Array<{ slug: string; igdbId: number }>
}

/** The outcome of one post draft save. */
export type PostDraftSave =
    /** The server saved the post, and `digest` names the saved version. */
    | { kind: 'saved'; id: string; digest: string }
    /** The server refused the save, so nothing was written. */
    | { kind: 'rejected'; error: FormSubmitError }
    /**
     * The save may have been written, but its answer was lost or incomplete. `id` is set when the
     * answer still named the post.
     */
    | { kind: 'unconfirmed'; id?: string }

const savedPostSchema = z.object({ id: z.string().min(1), digest: z.string().min(1) })
const namedPostSchema = z.object({ id: z.string().min(1) })

/**
 * Save a post draft and return the digest of the version that this save wrote, so the editor can
 * publish exactly that version. `submitForm()` returns only the id of a success, so this reads a
 * copy of the same answer.
 */
export async function submitPostDraft(values: PostDraftValues): Promise<PostDraftSave> {
    let answer: Response | undefined
    const [error] = await submitForm('post', values, {
        fetch: async (input, init) => {
            const response = await fetch(input, init)
            if (response.ok) answer = response.clone()
            return response
        },
    })
    if (error) {
        // A 4xx answer refuses the save before or at its guarded write. Without an answer, after a
        // redirect, or after a server error, the post may exist.
        return error.status >= 400 && error.status < 500
            ? { kind: 'rejected', error }
            : { kind: 'unconfirmed' }
    }

    const body: unknown = await answer?.json().catch(() => undefined)
    const saved = savedPostSchema.safeParse(body)
    if (saved.success) return { kind: 'saved', ...saved.data }
    const named = namedPostSchema.safeParse(body)
    return named.success ? { kind: 'unconfirmed', id: named.data.id } : { kind: 'unconfirmed' }
}
