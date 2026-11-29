/** 鸿蒙端入口 Ability：只加载首页，后续在这里接入服务层与页面对话。 */

import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit'
import { window } from '@kit.ArkUI'

export default class EntryAbility extends UIAbility {
  onCreate(_want: Want, _launchParam: AbilityConstant.LaunchParam): void {
    // 空白工程：启动参数暂不处理。
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (error) => {
      if (error.code !== 0) {
        console.error(`加载首页失败：${JSON.stringify(error)}`)
      }
    })
  }
}
