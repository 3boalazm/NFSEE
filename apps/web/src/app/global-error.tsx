"use client";

import { useEffect } from "react";
import { reportBrowserError } from "@/lib/report-error";

// Replaces the root layout when it fails, so there is no i18n provider and no global CSS here:
// inline styles, both languages.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    reportBrowserError(error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          boxSizing: "border-box",
          background: "#f7f7f8",
          color: "#111114",
          fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif',
        }}
      >
        <title>Something went wrong · NFSEE</title>
        <div
          role="alert"
          style={{
            width: "100%",
            maxWidth: 400,
            background: "#fff",
            border: "1px solid #e6e6ea",
            borderRadius: 16,
            padding: 32,
            textAlign: "center",
            boxSizing: "border-box",
          }}
        >
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Something went wrong</h1>
          <p style={{ margin: "8px 0 0", fontSize: 14, color: "#6b6b76" }}>
            An unexpected error happened and we&apos;ve been notified. Please try again.
          </p>
          <div dir="rtl" lang="ar" style={{ marginTop: 20 }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>حدث خطأ ما</h2>
            <p style={{ margin: "8px 0 0", fontSize: 14, color: "#6b6b76" }}>حدث خطأ غير متوقع وتم إبلاغنا به. يرجى المحاولة مرة أخرى.</p>
          </div>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              marginTop: 24,
              height: 40,
              padding: "0 16px",
              border: 0,
              borderRadius: 8,
              background: "#111114",
              color: "#fff",
              fontSize: 14,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Try again · حاول مرة أخرى
          </button>
        </div>
      </body>
    </html>
  );
}
