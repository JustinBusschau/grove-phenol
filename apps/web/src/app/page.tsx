import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export default function HomePage() {
  return (
    <div className="mx-auto max-w-xl py-8 text-center sm:py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Welcome to Phenol</h1>
      <p className="mx-auto mt-3 max-w-md text-base text-muted-foreground">
        Medication management and infusion process checklists
      </p>
      <Card className="mt-8 text-left">
        <CardHeader>
          <CardTitle>Getting started</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Log in to access the system, or contact your administrator for
            account setup.
          </p>
          <Button asChild>
            <a href="/login">Log in</a>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
