import type Message from '#models/message'
import Channel from '#models/channel'
import socket from '@rlanz/socket/services/main'
import db from '@adonisjs/lucid/services/db'

/**
 * Údaje pre notifikáciu o novej správe (UC8), udalosť message.notification na users/:id.
 * Ide na osobný odber, lebo klient odoberá správy iba aktívneho kanála – notifikácia
 * musí prísť aj z ostatných kanálov. Obsahuje všetko na zobrazenie, klient nič nedohľadáva.
 */
export interface MessageNotificationDto {
  messageId: number
  channelId: number
  channelName: string
  authorNickName: string
  content: string
  mentionedUserIds: number[]
}

/**
 * Notifikácie o nových správach (UC8).
 *
 * Kto ich dostane, rozhoduje server (recipientIds). Klient už iba skontroluje,
 * či je aplikácia skrytá (AppVisibility) a či prehliadač notifikácie povolil.
 */
export default class NotificationService {
  /**
   * Členovia kanála, ktorým sa má ukázať notifikácia o novej správe:
   * - iba stav online (nie DND, nie offline),
   * - nie autor správy,
   * - kto má notify_mentions_only, iba ak je medzi mentionedUserIds.
   */
  static async recipientIds(
    channelId: number,
    authorId: number,
    mentionedUserIds: number[]
  ): Promise<number[]> {
    // Clenovia kanala spolu s ich stavom a nastavenim notifikacii
    const rows = await db
      .from('channel_members')
      .join('users', 'users.id', 'channel_members.user_id')
      .where('channel_members.channel_id', channelId)
      // DND ani offline notifikaciu nedostane
      .where('users.status', 'online')
      // autor nepotrebuje notifikaciu o vlastnej sprave
      .whereNot('users.id', authorId)
      // "iba adresovane": bud ho nema zapnute, alebo je v tejto sprave zmieneny
      .where((query) => {
        query.where('users.notify_mentions_only', false).orWhereIn('users.id', mentionedUserIds)
      })
      .select('users.id')

    return rows.map((row) => row.id as number)
  }

  /**
   * Pošle message.notification každému príjemcovi na jeho osobný odber users/:id.
   * Správa musí mať načítané mentionedUsers (rovnako ako pre MessageTransformer).
   */
  static async notifyAboutMessage(message: Message, authorNickName: string): Promise<void> {
    const mentionedUserIds = message.mentionedUsers.map((user) => user.id)
    const recipientIds = await this.recipientIds(
      message.channelId,
      message.authorId,
      mentionedUserIds
    )
    if (recipientIds.length === 0) return

    const channel = await Channel.find(message.channelId)
    if (!channel) return

    const data: MessageNotificationDto = {
      messageId: message.id,
      channelId: message.channelId,
      channelName: channel.name,
      authorNickName,
      content: message.content,
      mentionedUserIds,
    }

    for (const id of recipientIds) {
      socket.to(`users/${id}`).emit('message.notification', data)
    }
  }
}
