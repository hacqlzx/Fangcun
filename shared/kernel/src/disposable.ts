/** 可释放资源工具：统一的 Disposable 适配与逆序释放容器。 */

import type { Disposable } from '@fangcun/contracts'

/** 把普通清理函数包装成 Disposable。 */
export function toDisposable(dispose: () => void): Disposable {
  return { dispose }
}

/** 资源袋：重复 dispose 安全，单个资源抛错不影响其余资源。 */
export class DisposableStore implements Disposable {
  private readonly items: Disposable[] = []
  private disposed = false

  add<T extends Disposable>(item: T): T {
    if (this.disposed) {
      try {
        item.dispose()
      } catch (error) {
        void error
      }
      return item
    }
    this.items.push(item)
    return item
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const item of this.items.splice(0).reverse()) {
      try {
        item.dispose()
      } catch (error) {
        void error
      }
    }
  }
}
