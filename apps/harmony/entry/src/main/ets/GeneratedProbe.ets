import {
  PhoneDevice,
  PhoneDeviceBackend,
  PhoneDeviceConnectionType,
  PhoneDeviceState,
  TransferPhase,
} from './generated/Contracts'
import { FangcunTokens } from './generated/Theme'

/**
 * 技术验证用探针：引用生成的契约与令牌，确保生成物参与编译。
 * 尚未接入业务；正式接入服务层时删除。
 */
export function generatedContractProbe(): string {
  const device: PhoneDevice = {
    serial: 'probe',
    state: PhoneDeviceState.UNKNOWN,
    model: 'probe',
    backend: PhoneDeviceBackend.ANDROID,
    connectionType: PhoneDeviceConnectionType.USB,
    isReady: false,
    hardwareId: '',
    displayName: 'probe',
  }
  return `${TransferPhase.IDLE} / ${device.displayName} / ${FangcunTokens.bg}`
}
