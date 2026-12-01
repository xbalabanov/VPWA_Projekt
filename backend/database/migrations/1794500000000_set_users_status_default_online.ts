import { BaseSchema } from '@adonisjs/lucid/schema'

// UC9: offline = server používateľovi nedoručuje nové správy. Doteraz bol predvolený stav
// 'offline', takže nový účet (registrácia, seed, testy) by správy nedostával, kým si stav
// sám nezmení. Predvolený stav je preto 'online'.
// Stav sa doteraz nedal nastaviť, preto existujúcich 'offline' používateľov prepneme tiež.
// https://lucid.adonisjs.com/docs/migrations#altering-tables
export default class extends BaseSchema {
  protected tableName = 'users'

  async up() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('status').notNullable().defaultTo('online').alter({ alterType: false })
    })
    this.defer(async (db) => {
      await db.from(this.tableName).where('status', 'offline').update({ status: 'online' })
    })
  }

  async down() {
    this.schema.alterTable(this.tableName, (table) => {
      table.string('status').notNullable().defaultTo('offline').alter({ alterType: false })
    })
  }
}
