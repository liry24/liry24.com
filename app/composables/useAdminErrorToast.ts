export const toastAdminError = (error: unknown, fallback: string, title?: string) => {
    const message =
        typeof error === 'string' ? error || fallback : adminErrorMessage(error, fallback)
    useToast().add(
        title
            ? { title, description: message, color: 'error' }
            : { title: message, color: 'error' },
    )
}
