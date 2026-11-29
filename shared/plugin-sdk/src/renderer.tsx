/**
 * 功能包渲染侧 SDK 入口：客户端、Provider 与 hooks 分文件实现。
 * 所有请求都经固定 IPC 网关，featureId 决定 ACL 与发布者身份。
 */

export * from './client'
export * from './hooks'
export * from './runtime'
