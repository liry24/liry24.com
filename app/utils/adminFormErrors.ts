export async function focusFirstInvalidField(container: HTMLElement | null | undefined) {
    await nextTick()
    const invalid = container?.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (!invalid) return
    const details = invalid.closest('details')
    if (details) details.open = true
    invalid.focus()
}
