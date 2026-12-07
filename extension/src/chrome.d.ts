// The small slice of the extension API Breadcrumbs uses.
declare namespace chrome {
  namespace runtime {
    function sendMessage<T = unknown>(message: unknown): Promise<T>;
    const onMessage: {
      addListener(
        cb: (message: any, sender: unknown, sendResponse: (response: unknown) => void) => boolean | void,
      ): void;
    };
    const lastError: { message?: string } | undefined;
  }
  namespace action {
    const onClicked: { addListener(cb: (tab: { id?: number; url?: string }) => void): void };
  }
  namespace tabs {
    function sendMessage(tabId: number, message: unknown): Promise<unknown>;
  }
}
