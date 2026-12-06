import { authenticateWithAdonisAuth, defineConfig } from '@rlanz/socket'
import type User from '#models/user'

const LOCAL_FRONTEND_ORIGIN =
  /^http:\/\/(localhost|127\.0\.0\.1|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}):9000$/

// Podľa materiálu predmetu:
// https://github.com/kurice/vpwa27/blob/main/prednasky/slek/part1/readme.md#websockety
export default defineConfig({
  websocket: {
    path: '/socket',

    // Heartbeat: klient, ktorý do 5 s neodpovie na ping, sa odpojí – spustí sa onLeave
    // a jeho draft u ostatných zmizne (B7, timeout zaniknutého klienta).
    pingInterval: '10s',
    pingTimeout: '5s',

    // Frontend (port 9000) z tohto počítača alebo z lokálnej siete (mobil na tej istej Wi-Fi).
    // Súkromné rozsahy IPv4: 10.x, 172.16–31.x, 192.168.x. Iné stránky sa pripojiť nesmú.
    origin: (origin) => LOCAL_FRONTEND_ORIGIN.test(origin),

    middleware: [
      () => import('@adonisjs/session/session_middleware'),
      () => import('@adonisjs/auth/initialize_auth_middleware'),
    ],

    authenticate: authenticateWithAdonisAuth<User>(),
  },
})
