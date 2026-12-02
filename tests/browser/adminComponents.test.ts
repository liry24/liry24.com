import { render } from '@nuxt/test-utils/browser'
import { expect, test } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { defineComponent, h, ref } from 'vue'

import EntrySlug from '../../app/components/admin/entry/EntrySlug.vue'
import PostScheduleDialog from '../../app/components/admin/PostScheduleDialog.vue'
import Field from '../../packages/ui/src/runtime/components/Field.vue'
import ReorderList from '../../packages/ui/src/runtime/components/ReorderList.vue'
import TagInput from '../../packages/ui/src/runtime/components/TagInput.vue'

test('reordering by keyboard previews, cancels with focus restored, and commits', async () => {
    const initial = ['TypeScript', 'Vue']
    const reversed = ['Vue', 'TypeScript']
    const items = initial.map((id) => ({ id }))
    const model = ref(initial)
    const screen = await render(
        defineComponent({
            setup: () => () =>
                h(
                    ReorderList,
                    {
                        items,
                        active: true,
                        disabled: false,
                        label: (item: { id: string }) => item.id,
                        modelValue: model.value,
                        'onUpdate:modelValue': (value: Array<string>) => {
                            model.value = value
                        },
                    },
                    { default: ({ item }: { item: { id: string } }) => item.id },
                ),
        }),
        { route: false },
    )
    const order = () =>
        screen
            .getByRole('listitem')
            .elements()
            .map((item) => item.getAttribute('data-item-id'))
    const handle = screen.getByRole('button', { name: 'Reorder TypeScript' })

    await userEvent.tab()
    await expect.element(handle).toHaveFocus()
    await userEvent.keyboard(' {ArrowDown}')
    await expect.poll(order).toEqual(reversed)
    expect(model.value).toEqual(initial)
    await userEvent.keyboard('{Escape}')
    await expect.poll(order).toEqual(initial)
    await expect.element(handle).toHaveFocus()

    await userEvent.keyboard(' {ArrowDown} ')
    await expect.poll(() => model.value).toEqual(reversed)
    await expect.poll(order).toEqual(reversed)
})

test('selects a tag suggestion and adds a custom tag with Enter', async () => {
    const model = ref<Array<string>>([])
    const screen = await render(
        defineComponent({
            setup: () => () =>
                h(Field, { label: 'Tags' }, () =>
                    h(TagInput, {
                        suggestions: ['dev'],
                        modelValue: model.value,
                        'onUpdate:modelValue': (value: Array<string>) => {
                            model.value = value
                        },
                    }),
                ),
        }),
        { route: false },
    )

    await screen.getByRole('button', { name: 'Show tag suggestions' }).click()
    await page.getByRole('option', { name: 'dev', exact: true }).click()
    const tags = screen.getByRole('combobox', { name: 'Tags' })
    await tags.fill('interface design')
    await userEvent.keyboard('{Enter}')
    await expect.element(screen.getByRole('button', { name: 'Remove dev' })).toBeVisible()
    await expect
        .element(screen.getByRole('button', { name: 'Remove interface design' }))
        .toBeVisible()
    expect(model.value).toEqual(['dev', 'interface design'])
})

test('keeps the slug value when manual input is hidden and shown again', async () => {
    const slug = ref('')
    const manual = ref(false)
    const screen = await render(
        defineComponent({
            setup: () => () =>
                h(EntrySlug, {
                    modelValue: slug.value,
                    'onUpdate:modelValue': (value: string | undefined) => {
                        slug.value = value ?? ''
                    },
                    manual: manual.value,
                    'onUpdate:manual': (value: boolean) => {
                        manual.value = value
                    },
                }),
        }),
        { route: false },
    )

    const toggle = screen.getByRole('checkbox', { name: 'Enter slug manually' })
    const input = screen.getByLabelText('Slug', { exact: true })
    await expect.element(input).not.toBeInTheDocument()
    await toggle.click()
    await input.fill('custom-artwork-slug')
    await toggle.click()
    await expect.element(input).not.toBeInTheDocument()
    await toggle.click()
    await expect.element(input).toHaveValue('custom-artwork-slug')
})

test('moves focus into the scheduling dialog and restores it on Escape', async () => {
    const open = ref(false)
    const trigger = ref<HTMLButtonElement | null>(null)
    const screen = await render(
        defineComponent({
            setup: () => () => [
                h(
                    'button',
                    {
                        ref: trigger,
                        onClick: () => {
                            open.value = true
                        },
                    },
                    'Publish options',
                ),
                h(PostScheduleDialog, {
                    open: open.value,
                    'onUpdate:open': (value: boolean) => {
                        open.value = value
                    },
                    finalFocus: () => trigger.value,
                }),
            ],
        }),
        { route: false },
    )

    const publish = screen.getByRole('button', { name: 'Publish options' })
    await publish.click()
    const dialog = page.getByRole('dialog', { name: 'Scheduled publish' })
    const input = dialog.getByLabelText('Schedule at', { exact: true })
    await expect.element(input).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    await expect.element(dialog).not.toBeInTheDocument()
    await expect.element(publish).toHaveFocus()
})
