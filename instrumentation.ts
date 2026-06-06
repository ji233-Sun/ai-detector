// Next.js 服务端启动钩子：进程启动时拉起后端周期检测调度器。
// 只在 Node.js 运行时启动一次，与请求/访问量无关。

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startScheduler } = await import("@/lib/scheduler");
    startScheduler();
  }
}
