/** 服务器工作台图标：与导航和工具页面共用图标母版。 */

import { Icon } from '@fangcun/ui'

interface GlyphProps {
  readonly size?: number
}

/** 服务器机架图标。 */
export function ServerGlyph({ size = 16 }: GlyphProps) {
  return <Icon name="server" size={size} />
}

/** 刷新图标。 */
export function RefreshGlyph({ size = 16 }: GlyphProps) {
  return <Icon name="refresh" size={size} />
}
