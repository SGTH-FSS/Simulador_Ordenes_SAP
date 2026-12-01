import type { ReactNode } from "react"

export const metadata = {
  title: "Órdenes de Compra SAP",
  description: "Agente conversacional que prepara y crea órdenes de compra en un SAP simulado.",
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", background: "#f5f6f8", color: "#1b1f24" }}>
        {children}
      </body>
    </html>
  )
}
