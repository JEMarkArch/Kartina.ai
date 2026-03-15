"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

const TOUR_KEY = "onboarding-tour-completed";

const steps = [
  {
    id: "upload",
    title: "Upload a dataset",
    description: "Start by uploading your data to explore and analyze.",
    target: "[data-tour='upload']",
  },
  {
    id: "chat",
    title: "Chat with your data",
    description: "Ask questions in natural language and get insights from your data.",
    target: "[data-tour='chat']",
  },
  {
    id: "dashboards",
    title: "Build dashboards",
    description: "Create visual dashboards to share and present your findings.",
    target: "[data-tour='dashboards']",
  },
];

export function OnboardingTour() {
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const completed = localStorage.getItem(TOUR_KEY);
    if (completed) return;
    setVisible(true);
  }, []);

  useEffect(() => {
    if (!visible || step >= steps.length) return;
    const el = document.querySelector(steps[step].target);
    if (el) {
      const rect = el.getBoundingClientRect();
      setPosition({
        top: rect.bottom + 8,
        left: rect.left + rect.width / 2,
      });
    } else {
      setPosition({ top: window.innerHeight / 2 - 80, left: window.innerWidth / 2 - 150 });
    }
  }, [visible, step]);

  function complete() {
    localStorage.setItem(TOUR_KEY, "true");
    setVisible(false);
    setStep(0);
  }

  function next() {
    if (step >= steps.length - 1) {
      complete();
    } else {
      setStep((s) => s + 1);
    }
  }

  if (!visible || step >= steps.length) return null;

  const current = steps[step];

  return (
    <>
      <div
        className="fixed inset-0 z-[100] bg-black/40"
        onClick={complete}
        aria-hidden
      />
      <div
        className="fixed z-[101] w-80 -translate-x-1/2 rounded-lg border border-border bg-background p-4 shadow-lg before:absolute before:-top-2 before:left-1/2 before:-translate-x-1/2 before:border-8 before:border-transparent before:border-b-border before:content-[''] after:absolute after:-top-[7px] after:left-1/2 after:-translate-x-1/2 after:border-[7px] after:border-transparent after:border-b-background after:content-['']"
        style={
          position
            ? { top: position.top, left: position.left }
            : { top: "50%", left: "50%", transform: "translate(-50%, -50%)" }
        }
      >
        <h3 className="font-semibold">{current.title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{current.description}</p>
        <div className="mt-4 flex justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={complete}>
            Skip
          </Button>
          <Button size="sm" onClick={next}>
            {step >= steps.length - 1 ? "Done" : "Next"}
          </Button>
        </div>
      </div>
    </>
  );
}
