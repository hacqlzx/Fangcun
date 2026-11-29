/** 鸿蒙端首页：空白占位，后续按场景替换为原生界面。 */

import { generatedContractProbe } from '../GeneratedProbe'

@Entry
@Component
struct Index {
  build() {
    Column({ space: 12 }) {
      Text('方寸')
        .fontSize(28)
        .fontWeight(FontWeight.Medium)
      Text('鸿蒙端空白工程')
        .fontSize(14)
        .fontColor('#4b564e')
      Text('后续在这里接入原生界面与服务层')
        .fontSize(12)
        .fontColor('#647068')
      Text(`契约探针：${generatedContractProbe()}`)
        .fontSize(10)
        .fontColor('#8a948c')
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor('#f4f5ef')
  }
}
