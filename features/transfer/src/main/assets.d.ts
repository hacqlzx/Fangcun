// raw 资源导入的类型声明：手机页面的 HTML / JS / CSS 由打包器以字符串内联。

declare module '*.html?raw' {
  const content: string
  export default content
}

declare module '*.js?raw' {
  const content: string
  export default content
}

declare module '*.css?raw' {
  const content: string
  export default content
}
