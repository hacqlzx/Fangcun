/** 浏览器端桥接：暂未连接桌面基座，内核调用统一返回不可用错误。 */

import { type BridgeApi, busError, kernelChannels } from '@fangcun/contracts'

const unavailable = busError('service_unavailable', '浏览器端暂未接入桌面基座')

const kernelRequestChannels = new Set<string>([
  kernelChannels.busPublish,
  kernelChannels.busSubscribe,
  kernelChannels.serviceCall,
])

/** Web 端的渲染桥：只承接基座通信，未实现的能力明确返回不可用。 */
export const webBridge: BridgeApi = {
  invoke(channel) {
    // 服务统一报告不可用，让功能页进入正常的空态，而不是一直等待。
    if (channel === kernelChannels.serviceDescribe) {
      return Promise.resolve({ ok: true, available: false, version: null })
    }
    if (kernelRequestChannels.has(channel)) {
      return Promise.resolve({ ok: false, error: unavailable })
    }
    return Promise.reject(new Error(`浏览器端不支持通道：${channel}`))
  },
  send() {
    // 浏览器端没有单向输入通道。
  },
  subscribe() {
    // 没有主进程推送，返回空订阅。
    return () => undefined
  },
}
