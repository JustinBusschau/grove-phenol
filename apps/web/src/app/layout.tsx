import './globals.css'
import { Inter } from 'next/font/google'
import Nav from '@/components/Nav'
import { WorkSessionProvider } from '@/components/WorkSessionProvider'

const inter = Inter({ subsets: ['latin'] })

export const metadata = {
  title: 'Phenol - Medication Management',
  description: 'Web-based MVP for medication management and infusion process checklists',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <WorkSessionProvider>
          <div className="flex min-h-screen flex-col">
            <header className="sticky top-0 z-40 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
              <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-6 px-4 py-3 sm:py-4">
                <a
                  href="/dashboard"
                  className="text-lg font-semibold tracking-tight text-primary"
                >
                  Phenol
                </a>
                <Nav />
              </div>
            </header>
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
              {children}
            </main>
            <footer className="border-t py-6">
              <p className="text-center text-xs text-muted-foreground">
                &copy; 2024 Phenol. Clinical safety first.
              </p>
            </footer>
          </div>
        </WorkSessionProvider>
      </body>
    </html>
  )
}
