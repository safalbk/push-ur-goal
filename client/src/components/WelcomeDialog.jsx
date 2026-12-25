import { useEffect, useRef } from "react";

export default function WelcomeDialog({ onClose }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    dialogRef.current?.focus();

    function onKeyDown(event) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop welcome-backdrop" onClick={onClose}>
      <div
        className="modal welcome-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-dialog-title"
        aria-describedby="welcome-dialog-message"
        ref={dialogRef}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <h2 id="welcome-dialog-title">
            Welcome champ
            <span className="welcome-icons" aria-hidden="true">
              🎯 🏆
            </span>
          </h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <p id="welcome-dialog-message">keep push ur self, you are doing great !</p>
        <div className="modal-actions">
          <button type="button" className="primary" onClick={onClose}>
            Let's go
          </button>
        </div>
      </div>
    </div>
  );
}
