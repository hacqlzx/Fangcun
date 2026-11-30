/**
 * 网络工具箱装配：本机网络信息、局域网扫描与 Ping 三个能力。
 * 探测在主进程完成，渲染层不接触系统命令或网络套接字。
 */

import {
  type FeatureHandle,
  type FeatureMainContext,
  networkChannels,
  networkInfoSchema,
  networkPingCancelInputSchema,
  networkPingEventSchema,
  networkPingInputSchema,
  networkPingStartOutcomeSchema,
  networkScanInputSchema,
  networkScanOutcomeSchema,
  networkVoidOutcomeSchema,
} from '@fangcun/contracts'
import { emit, handle } from '@fangcun/ipc/main'
import { PingService } from './ping'
import { NetworkService } from './service'

/** 注册网络工具箱：网卡信息、局域网扫描与 Ping。 */
export async function registerNetworkFeature(context: FeatureMainContext): Promise<FeatureHandle> {
  const service = new NetworkService()
  const ping = new PingService()

  handle(networkChannels.info, networkInfoSchema, () => service.getInfo())
  handle(
    networkChannels.scan,
    networkScanInputSchema,
    networkScanOutcomeSchema,
    ({ address }) => service.scan(address),
  )
  handle(
    networkChannels.pingStart,
    networkPingInputSchema,
    networkPingStartOutcomeSchema,
    (input) =>
      ping.start(input, {
        onEvent: (event) => emit(networkChannels.pingEvent, networkPingEventSchema, event),
      }),
  )
  handle(
    networkChannels.pingCancel,
    networkPingCancelInputSchema,
    networkVoidOutcomeSchema,
    ({ runId }) => ping.cancel(runId),
  )

  context.log.info('网络工具箱已注册')
  return { dispose: () => ping.dispose() }
}
