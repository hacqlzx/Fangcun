/** 示例 JSON：覆盖对象、数组、中文字符串、布尔、null 与嵌套，用于空态一键体验。 */

export const SAMPLE_JSON = `{
  "name": "fangcun",
  "version": "0.35.0",
  "enabled": true,
  "maintainer": null,
  "features": [
    { "id": "servers", "group": "devices", "order": 10 },
    { "id": "devtools", "group": "develop", "order": 120 }
  ],
  "workspace": {
    "title": "方寸工具箱",
    "density": "comfortable",
    "shortcuts": ["home", "favorites", "settings"]
  }
}`
