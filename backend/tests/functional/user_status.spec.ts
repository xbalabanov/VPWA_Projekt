import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import socket from '@rlanz/socket/services/main'
import type { ApiClient } from '@japa/api-client'
import User from '#models/user'
import ChannelMembershipService from '#services/channel_membership_service'
import type { UserStatus } from '#validators/user'

// Stav online / DND / offline (UC9): uloženie, oznámenie ostatným a nedoručovanie offline.
test.group('PATCH /account/status', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.teardown(() => socket.restore())

  async function user(nick: string) {
    const created = await User.create({
      firstName: 'Test',
      lastName: nick,
      nickName: nick,
      email: `${nick}@test.sk`,
      password: 'heslo1234',
    })
    // status doplní DB predvolenou hodnotou
    await created.refresh()
    return created
  }

  // admin a anna zdieľajú dva kanály, cyril je s annou iba v druhom, dusan s nikým
  async function setup() {
    const admin = await user('s_admin')
    const anna = await user('s_anna')
    const cyril = await user('s_cyril')
    const dusan = await user('s_dusan')
    const first = await ChannelMembershipService.createChannel('s_prvy', false, admin.id)
    const second = await ChannelMembershipService.createChannel('s_druhy', false, admin.id)
    await ChannelMembershipService.addMember(first, anna.id)
    await ChannelMembershipService.addMember(second, anna.id)
    await ChannelMembershipService.addMember(second, cyril.id)
    return { admin, anna, cyril, dusan, first, second }
  }

  // value: string, lebo jeden test posiela aj neplatný stav (typovaný klient by ho odmietol)
  const status = (client: ApiClient, u: User, value: string) =>
    client
      .patch('/api/v1/account/status')
      .json({ status: value as UserStatus })
      .loginAs(u)

  test('nový používateľ je predvolene online', async ({ assert }) => {
    const anna = await user('s_nova')
    assert.equal(anna.status, 'online')
  })

  test('zmena stavu sa uloží a vráti profil', async ({ assert, client }) => {
    const { anna } = await setup()

    const response = await status(client, anna, 'dnd')

    response.assertStatus(200)
    response.assertBodyContains({ data: { id: anna.id, status: 'dnd' } })
    await anna.refresh()
    assert.equal(anna.status, 'dnd')
  })

  test('neplatný stav = 422, neprihlásený = 401', async ({ client }) => {
    const { anna } = await setup()

    const invalid = await status(client, anna, 'away')
    invalid.assertStatus(422)

    const anonymous = await client.patch('/api/v1/account/status').json({ status: 'dnd' })
    anonymous.assertStatus(401)
  })

  test('zmenu dostanem ja a ľudia z mojich kanálov, cudzí nie', async ({ client }) => {
    const { admin, anna, cyril, dusan } = await setup()
    const fake = socket.fake()

    await status(client, anna, 'offline')

    const data = { data: { userId: anna.id, status: 'offline' } }
    fake.assertEmittedTo(`users/${anna.id}`, 'user.status.changed', data)
    fake.assertEmittedTo(`users/${admin.id}`, 'user.status.changed', data)
    fake.assertEmittedTo(`users/${cyril.id}`, 'user.status.changed', data)
    fake.assertNotEmittedTo(`users/${dusan.id}`, 'user.status.changed')
    // admin je s annou v dvoch kanáloch, ale udalosť dostane iba raz
    fake.assertCount(3, { event: 'user.status.changed' })
  })

  test('rovnaký stav znova neoznamuje', async ({ client }) => {
    const { anna } = await setup()
    const fake = socket.fake()

    await status(client, anna, 'online')

    fake.assertCount(0, { event: 'user.status.changed' })
  })

  test('offline člen nedostane novú správu, online áno', async ({ client }) => {
    const { admin, anna, cyril, second } = await setup()
    await status(client, cyril, 'offline')
    const fake = socket.fake()

    const response = await client
      .post(`/api/v1/channels/${second.id}/messages`)
      .json({ content: 'ahoj všetci' })
      .loginAs(admin)

    response.assertStatus(201)
    fake.assertEmittedTo(`channels/${second.id}/${anna.id}`, 'message.created')
    fake.assertEmittedTo(`channels/${second.id}/${admin.id}`, 'message.created')
    fake.assertNotEmittedTo(`channels/${second.id}/${cyril.id}`, 'message.created')
  })

  test('DND člen správy dostáva (tlmia sa iba notifikácie)', async ({ client }) => {
    const { admin, anna, first } = await setup()
    await status(client, anna, 'dnd')
    const fake = socket.fake()

    await client
      .post(`/api/v1/channels/${first.id}/messages`)
      .json({ content: 'ahoj' })
      .loginAs(admin)

    fake.assertEmittedTo(`channels/${first.id}/${anna.id}`, 'message.created')
  })

  test('offline člen nedostane ani rozpísaný draft', async ({ client }) => {
    const { admin, anna, cyril, second } = await setup()
    await status(client, cyril, 'offline')
    const fake = socket.fake()

    await client.put(`/api/v1/channels/${second.id}/typing`).json({ text: 'píšem…' }).loginAs(admin)

    fake.assertEmittedTo(`channels/${second.id}/${anna.id}`, 'typing.updated')
    fake.assertNotEmittedTo(`channels/${second.id}/${cyril.id}`, 'typing.updated')
    fake.assertNotEmittedTo(`channels/${second.id}/${admin.id}`, 'typing.updated')
  })

  // „po prepnutí do online sú kanály automaticky aktualizované“ – počas offline nie.
  test('offline používateľ nedostane pozvánku naživo, online áno', async ({ client }) => {
    const { admin, dusan, first } = await setup()
    await status(client, dusan, 'offline')
    const fake = socket.fake()

    const response = await client
      .post(`/api/v1/channels/${first.id}/invitations`)
      .json({ nickName: 's_dusan' })
      .loginAs(admin)

    response.assertStatus(201)
    fake.assertNotEmittedTo(`users/${dusan.id}`, 'invitation.created')

    // Po návrate do online ju dostane z GET /invitations (syncAfterOffline), ďalšie naživo.
    await status(client, dusan, 'online')
    await client
      .post(`/api/v1/channels/${first.id}/invitations`)
      .json({ nickName: 's_dusan' })
      .loginAs(admin)
    const invitations = await client.get('/api/v1/invitations').loginAs(dusan)
    invitations.assertBodyContains({ data: [{ channelId: first.id }] })
  })

  test('offline člen nedostane zmenu členstva, online člen áno', async ({ client }) => {
    const { admin, anna, dusan } = await setup()
    await status(client, anna, 'offline')
    const fake = socket.fake()

    const response = await client
      .post('/api/v1/channels/join')
      .json({ name: 's_prvy' })
      .loginAs(dusan)

    response.assertStatus(200)
    fake.assertEmittedTo(`users/${admin.id}`, 'membership.changed')
    fake.assertNotEmittedTo(`users/${anna.id}`, 'membership.changed')
  })
})
