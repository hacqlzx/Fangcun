/** 内核错误类型：把总线 ACL / 冲突错误转换成可终止功能包注册的异常。 */

import type { BusError } from '@fangcun/contracts'

/** 功能包注册 / 提供能力时遇到 ACL 或冲突，直接终止该功能包注册。 */
export class FeatureCommunicationError extends Error {
  readonly code: BusError['code']

  constructor(error: BusError) {
    super(error.message)
    this.name = 'FeatureCommunicationError'
    this.code = error.code
  }
}
