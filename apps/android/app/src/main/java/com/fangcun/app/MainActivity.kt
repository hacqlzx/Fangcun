package com.fangcun.app

import android.app.Activity
import android.os.Bundle
import android.widget.TextView

/** 方寸 Android 端的空白入口；后续在这里按场景接入原生界面与服务层。 */
class MainActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContentView(
      TextView(this).apply {
        text = "方寸 · Android"
        textSize = 20f
        setPadding(48, 48, 48, 48)
      },
    )
  }
}
