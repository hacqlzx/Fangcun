/** 装饰用的手机桌面：只在已选设备、尚未投屏时出现，不承载数据。 */

import { PhoneIcon, type PhoneIconName } from '../icons'

export function DemoPhone() {
  const apps: readonly { icon: PhoneIconName; name: string; color: string }[] = [
    { icon: 'camera', name: '相机', color: 'slate' },
    { icon: 'image', name: '相册', color: 'blue' },
    { icon: 'globe', name: '浏览器', color: 'sage' },
    { icon: 'music', name: '音乐', color: 'plum' },
    { icon: 'folder', name: '文件', color: 'sand' },
    { icon: 'settings', name: '设置', color: 'slate' },
    { icon: 'cloud-sun', name: '天气', color: 'blue' },
    { icon: 'calendar', name: '日历', color: 'sage' },
  ]
  const dock: readonly { icon: PhoneIconName; color: string }[] = [
    { icon: 'phone', color: 'sage' },
    { icon: 'message', color: 'blue' },
    { icon: 'map', color: 'sand' },
    { icon: 'clock', color: 'plum' },
  ]
  return (
    <div className="phone-device-art" aria-hidden="true">
      <div className="phone-device-screen">
        <div className="phone-screen-bg" />
        <div className="phone-screen-orb" />
        <div className="phone-screen-orb is-alt" />
        <div className="phone-screen-rings" />
        <span className="phone-punch" />
        <div className="phone-device-status">
          <span>9:41</span>
          <span className="phone-device-stat">
            <PhoneIcon name="signal" size={12} />
            <PhoneIcon name="wifi-full" size={12} />
            <PhoneIcon name="battery" size={12} />
          </span>
        </div>
        <div className="phone-device-clock">
          <strong>09:41</strong>
          <span>11 月 26 日 周三</span>
          <span className="phone-device-weather">18° 多云</span>
        </div>
        <div className="phone-device-search">
          <PhoneIcon name="search" size={11} />
          <span>搜索应用、设置与文件</span>
        </div>
        <div className="phone-device-apps">
          {apps.map((app) => (
            <span key={app.name} className="phone-papp">
              <span className={`phone-pico c-${app.color}`}>
                <PhoneIcon name={app.icon} size={15} />
              </span>
              <span>{app.name}</span>
            </span>
          ))}
        </div>
        <div className="phone-device-dock">
          {dock.map((app) => (
            <span key={app.icon} className="phone-papp">
              <span className={`phone-pico c-${app.color}`}>
                <PhoneIcon name={app.icon} size={15} />
              </span>
            </span>
          ))}
        </div>
        <span className="phone-gesture" />
      </div>
    </div>
  )
}
