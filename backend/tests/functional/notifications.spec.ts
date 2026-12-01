import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import socket from '@rlanz/socket/services/main'
import type { ApiClient } from '@japa/api-client'
import User from '#models/user'
import ChannelMembershipService from '#services/channel_membership_service'

// Notifikácie o nových správach (UC8): nastavenie „iba adresované“ a výber príjemcov.
test.group('Notifikácie (UC8)', (group) => {
  group.each.setup(() => testUtils.db().withGlobalTransaction())
  group.each.teardown(() => socket.restore())

  async function user(nick: string, extra: Partial<User> = {}) {
    const created = await User.create({
      firstName: 'Test',
      lastName: nick,
      nickName: nick,
      email: `${nick}@test.sk`,
      password: 'heslo1234',
      ...extra,
    })
    await created.refresh()
    return created
  }

  // admin píše, ostatní sú v kanáli s rôznym stavom a nastavením
  async function setup() {
    const admin = await user('n_admin')
    const anna = await user('n_anna')
    const boris = await user('n_boris', { notifyMentionsOnly: true })
    const cyril = await user('n_cyril', { status: 'dnd' })
    const dusan = await user('n_dusan', { status: 'offline' })
    const channel = await ChannelMembershipService.createChannel('n_kanal', false, admin.id)
    for (const member of [anna, boris, cyril, dusan]) {
      await ChannelMembershipService.addMember(channel, member.id)
    }
    return { admin, anna, boris, cyril, dusan, channel }
  }

  const send = (client: ApiClient, author: User, channelId: number, content: string) =>
    client.post(`/api/v1/channels/${channelId}/messages`).json({ content }).loginAs(author)

  test('preferences: uloží notifyMentionsOnly a vráti profil', async ({ assert, client }) => {
    const anna = await user('n_pref')

    const response = await client
      .patch('/api/v1/account/preferences')
      .json({ notifyMentionsOnly: true })
      .loginAs(anna)

    response.assertStatus(200)
    response.assertBodyContains({ data: { id: anna.id, notifyMentionsOnly: true } })
    await anna.refresh()
    assert.isTrue(anna.notifyMentionsOnly)
  })

  test('preferences: neplatná hodnota = 422, neprihlásený = 401', async ({ client }) => {
    const anna = await user('n_pref')

    const invalid = await client
      .patch('/api/v1/account/preferences')
      .json({ notifyMentionsOnly: 'neviem' })
      .loginAs(anna)
    invalid.assertStatus(422)

    const guest = await client
      .patch('/api/v1/account/preferences')
      .json({ notifyMentionsOnly: true })
    guest.assertStatus(401)
  })

  test('správa bez zmienky: iba online členovia bez „iba adresované“, nie autor', async ({
    client,
  }) => {
    const { admin, anna, boris, cyril, dusan, channel } = await setup()
    const fake = socket.fake()

    const response = await send(client, admin, channel.id, 'ahoj všetci')

    response.assertStatus(201)
    fake.assertEmittedTo(`users/${anna.id}`, 'message.notification', {
      data: {
        messageId: response.body().data.id,
        channelId: channel.id,
        channelName: 'n_kanal',
        authorNickName: 'n_admin',
        content: 'ahoj všetci',
        mentionedUserIds: [],
      },
    })
    fake.assertNotEmittedTo(`users/${admin.id}`, 'message.notification')
    fake.assertNotEmittedTo(`users/${boris.id}`, 'message.notification')
    fake.assertNotEmittedTo(`users/${cyril.id}`, 'message.notification')
    fake.assertNotEmittedTo(`users/${dusan.id}`, 'message.notification')
  })

  test('správa so zmienkou: dostane ju aj člen s „iba adresované“', async ({ client }) => {
    const { admin, anna, boris, cyril, channel } = await setup()
    const fake = socket.fake()

    await send(client, admin, channel.id, '@n_boris @n_cyril pozrite')

    fake.assertEmittedTo(`users/${boris.id}`, 'message.notification')
    fake.assertEmittedTo(`users/${anna.id}`, 'message.notification')
    // DND nedostane notifikáciu ani pri zmienke
    fake.assertNotEmittedTo(`users/${cyril.id}`, 'message.notification')
  })

  test('zmienka iného používateľa nepomôže členovi s „iba adresované“', async ({ client }) => {
    const { admin, boris, channel } = await setup()
    const fake = socket.fake()

    await send(client, admin, channel.id, '@n_anna iba pre teba')

    fake.assertNotEmittedTo(`users/${boris.id}`, 'message.notification')
  })
})
