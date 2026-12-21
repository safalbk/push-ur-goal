import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { playCelebrationSound, prefersReducedMotion } from "../celebration";

const COLORS = ["#39d353", "#b6f5c4", "#f0b429", "#7dd3fc", "#f9a8d4", "#ffffff"];

function burstConfetti(canvas, origin) {
  const ctx = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * ratio;
  canvas.height = window.innerHeight * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

  const particles = Array.from({ length: 54 }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
    const speed = 3 + Math.random() * 6;
    return {
      x: origin.x,
      y: origin.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 4 + Math.random() * 5,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.3,
      life: 1,
      round: Math.random() > 0.55,
    };
  });

  let frame = 0;
  const started = performance.now();

  function draw(now) {
    const elapsed = now - started;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (const particle of particles) {
      particle.vy += 0.16;
      particle.vx *= 0.985;
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.rotation += particle.spin;
      particle.life = Math.max(0, 1 - elapsed / 1400);
      ctx.save();
      ctx.globalAlpha = particle.life;
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.rotation);
      ctx.fillStyle = particle.color;
      if (particle.round) {
        ctx.beginPath();
        ctx.arc(0, 0, particle.size / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-particle.size / 2, -particle.size / 4, particle.size, particle.size / 2);
      }
      ctx.restore();
    }
    if (elapsed < 1400) {
      frame = requestAnimationFrame(draw);
    } else {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}

function centerOf(rect) {
  if (!rect) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  return {
    x: Math.min(Math.max(x, 24), window.innerWidth - 24),
    y: Math.min(Math.max(y, 24), window.innerHeight - 24),
  };
}

export default function Celebration({ ref, targetRef, onArrive }) {
  const canvasRef = useRef(null);
  const stopConfetti = useRef(null);
  const [flights, setFlights] = useState([]);

  useImperativeHandle(ref, () => ({
    play({ sourceRect, points }) {
      playCelebrationSound();
      const origin = centerOf(sourceRect);

      if (!prefersReducedMotion() && canvasRef.current) {
        stopConfetti.current?.();
        stopConfetti.current = burstConfetti(canvasRef.current, origin);
      }

      const amount = Number(points) || 0;
      if (amount <= 0 || prefersReducedMotion()) {
        window.setTimeout(() => onArrive(amount), prefersReducedMotion() ? 0 : 450);
        return;
      }

      const destination = centerOf(targetRef.current?.getBoundingClientRect());
      const id = `${Date.now()}-${Math.random()}`;
      window.setTimeout(() => {
        setFlights((current) => [
          ...current,
          {
            id,
            amount,
            from: origin,
            to: destination,
          },
        ]);
      }, 350);
    },
  }));

  useEffect(() => () => stopConfetti.current?.(), []);

  function finishFlight(flight) {
    setFlights((current) => current.filter((item) => item.id !== flight.id));
    onArrive(flight.amount);
  }

  return (
    <div className="celebration-layer" aria-hidden="true">
      <canvas ref={canvasRef} className="confetti-canvas" />
      {flights.map((flight) => (
        <span
          key={flight.id}
          className="score-flight"
          style={{
            "--from-x": `${flight.from.x}px`,
            "--from-y": `${flight.from.y}px`,
            "--to-x": `${flight.to.x}px`,
            "--to-y": `${flight.to.y}px`,
            "--mid-x": `${(flight.from.x + flight.to.x) / 2}px`,
            "--mid-y": `${Math.min(flight.from.y, flight.to.y) - 70}px`,
          }}
          onAnimationEnd={() => finishFlight(flight)}
        >
          +{flight.amount}
        </span>
      ))}
    </div>
  );
}
