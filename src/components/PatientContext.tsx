"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  startTransition,
} from "react";
import { api } from "@/lib/api-client";
import type { Patient } from "@/lib/types";

type Ctx = {
  patients: Patient[];
  active: Patient | null;
  setActiveId: (id: string) => void;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  viewerName: string;
};

const PatientContext = createContext<Ctx | null>(null);

export function PatientProvider({ children }: { children: React.ReactNode }) {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewerName, setViewerName] = useState("");

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const data = await api<{
        patients: Patient[];
        viewer: { name: string };
      }>("/api/patients");
      startTransition(() => {
        setPatients(data.patients);
        setViewerName(data.viewer.name);
        setActiveId((prev) => {
          if (prev && data.patients.some((p) => p.id === prev)) return prev;
          const stored =
            typeof window !== "undefined"
              ? window.localStorage.getItem("glucose-active-patient")
              : null;
          if (stored && data.patients.some((p) => p.id === stored)) return stored;
          return data.patients[0]?.id ?? null;
        });
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : "تعذر التحميل";
      if (
        message.includes("family_key_required") ||
        message.includes('"status":401') ||
        message.includes("unauthorized")
      ) {
        if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
          window.location.href = "/login";
          return;
        }
      }
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.location.pathname.startsWith("/login")
    ) {
      setLoading(false);
      return;
    }
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (activeId) {
      window.localStorage.setItem("glucose-active-patient", activeId);
    }
  }, [activeId]);

  const active = patients.find((p) => p.id === activeId) ?? null;

  return (
    <PatientContext.Provider
      value={{
        patients,
        active,
        setActiveId: (id) => setActiveId(id),
        loading,
        error,
        refresh,
        viewerName,
      }}
    >
      {children}
    </PatientContext.Provider>
  );
}

export function usePatients() {
  const ctx = useContext(PatientContext);
  if (!ctx) throw new Error("usePatients outside provider");
  return ctx;
}
