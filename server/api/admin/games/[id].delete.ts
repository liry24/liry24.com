export default defineEventHandler(async (event) => {
    await requireAdminSession(event)
    const id = readDecodedRouterParam(event, 'id', 'Game not found')

    const catalog = gameCatalog()
    const existing = await catalog.get(id)
    if (!existing) throw createError({ status: 404, statusText: 'Game not found' })

    await validateGameRemoval(id)
    if (!(await catalog.remove(id)))
        throw createError({ status: 404, statusText: 'Game not found' })

    return { ok: true, id }
})
