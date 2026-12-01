import type User from '#models/user'
import type { UserStatus } from '#validators/user'
import socket from '@rlanz/socket/services/main'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'

/**
 * Stav používateľa online / DND / offline (UC9).
 *
 * - Stav je uložený v users.status, prežije odhlásenie aj reštart (nie je to stav socketu).
 * - Zmena sa oznámi udalosťou user.status.changed { userId, status } na osobný odber
 *   users/:id každému, kto so mnou zdieľa kanál, aj mne (moje ďalšie karty).
 * - offline: server mi nedoručuje nové správy ani drafty (onlineMemberIds).
 *   Po prepnutí do online si klient chýbajúce správy a kanály dotiahne sám.
 * - offline: nechodia ani udalosti kanálov, pozvánok a členstva (withoutOffline) –
 *   „po prepnutí do online sú kanály automaticky aktualizované“, nie počas offline.
 * - dnd: správy chodia, iba sa neukazujú notifikácie (UC8).
 */
export default class UserStatusService {
  /**
   * Komu oznámiť zmenu stavu: ja + všetci členovia kanálov, v ktorých som členom.
   * Každé ID iba raz.
   */
  static async audienceIds(userId: number): Promise<number[]> {
    // mine = moje členstvá, others = všetci členovia tých istých kanálov (aj ja)
    // https://lucid.adonisjs.com/docs/select-query-builder#join
    const rows = await db
      .from('channel_members as mine')
      .join('channel_members as others', 'others.channel_id', 'mine.channel_id')
      .where('mine.user_id', userId)
      .distinct('others.user_id')

    // Set: ja som tam aj ked nie som v ziadnom kanali a nikto nie je dvakrat
    return [...new Set([userId, ...rows.map((row) => row.user_id as number)])]
  }

  /**
   * Uloží nový stav a oznámi ho ostatným. Rovnaký stav znova neoznamuje.
   */
  static async changeStatus(user: User, status: UserStatus): Promise<void> {
    if (user.status === status) return

    user.status = status
    await user.save()

    // Stav je ulozeny - chyba dorucenia nesmie zmenit odpoved na chybu
    // Ostani ho uvidia aj pri dalsom nacitani clenov kanala
    try {
      const data = { userId: user.id, status }
      for (const id of await this.audienceIds(user.id)) {
        socket.to(`users/${id}`).emit('user.status.changed', data)
      }
    } catch (error) {
      logger.error({ err: error, userId: user.id }, 'Nepodarilo sa oznámiť zmenu stavu')
    }
  }

  /**
   * Z daných používateľov vráti tých, ktorí nie sú offline (poradie nezáleží).
   * Používa ChannelEventsService.send pre udalosti kanálov a pozvánok.
   */
  static async withoutOffline(userIds: number[]): Promise<number[]> {
    // whereIn s prazdnym polom by bola zbytocna query
    if (userIds.length === 0) return []

    const rows = await db
      .from('users')
      .whereIn('id', userIds)
      .whereNot('status', 'offline')
      .select('id')

    return rows.map((row) => row.id as number)
  }

  /**
   * Členovia kanála, ktorým sa majú doručovať nové správy a drafty – všetci okrem offline.
   * exceptUserId: autor draftu, ktorý svoj draft nepotrebuje.
   */
  static async onlineMemberIds(channelId: number, exceptUserId?: number): Promise<number[]> {
    const query = db
      .from('channel_members')
      .join('users', 'users.id', 'channel_members.user_id')
      .where('channel_members.channel_id', channelId)
      .whereNot('users.status', 'offline')
      .select('channel_members.user_id')

    if (exceptUserId !== undefined) {
      query.whereNot('channel_members.user_id', exceptUserId)
    }

    const rows = await query
    return rows.map((row) => row.user_id as number)
  }
}
