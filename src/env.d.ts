/// <reference types="vite/client" />

/** Put on the page by the Do It For IMD arcade. Missing everywhere else. */
interface PlayToEarnBridge {
  start(): void;
  coin(): void;
  task(): void;
  end(): void;
}

interface Window {
  PlayToEarn?: PlayToEarnBridge;
}
