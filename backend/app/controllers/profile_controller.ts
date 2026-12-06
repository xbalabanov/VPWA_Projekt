import UserTransformer from '#transformers/user_transformer'
import UserStatusService from '#services/user_status_service'
import { updateStatusValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'

export default class ProfileController {
  async show({ auth, serialize }: HttpContext) {
    return serialize(UserTransformer.transform(auth.getUserOrFail()))
  }

  /**
   * PATCH /api/v1/account/status { status } – zmena vlastného stavu (UC9).
   * Uloženie aj oznámenie ostatným rieši UserStatusService.changeStatus.
   */
  async updateStatus({ auth, request, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    const { status } = await request.validateUsing(updateStatusValidator)

    await UserStatusService.changeStatus(user, status)

    return serialize(UserTransformer.transform(user))
  }
}
