package com.fangcun.app

import com.fangcun.app.generated.PhoneDevice
import com.fangcun.app.generated.TransferPhase

/**
 * 技术验证用探针：引用生成的契约模型，确保生成物参与编译。
 * 尚未接入业务；正式接入服务层时删除。
 */
internal fun generatedContractProbe(): TransferPhase = TransferPhase.IDLE

/** 技术验证用探针：确认带嵌套枚举的模型类型可用。 */
internal fun generatedModelProbe(device: PhoneDevice): String =
    "${device.displayName} / ${device.state}"
