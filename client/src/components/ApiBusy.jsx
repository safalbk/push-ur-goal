import { useEffect, useState } from "react";
import { subscribeApiBusy } from "../api";

export default function ApiBusy() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let timer = 0;
    const unsubscribe = subscribeApiBusy((count) => {
      window.clearTimeout(timer);
      if (count > 0) {
        timer = window.setTimeout(() => setVisible(true), 180);
      } else {
        setVisible(false);
      }
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, []);

  if (!visible) return null;

  return (
    <div className="api-busy" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>Updating...</span>
    </div>
  );
}
