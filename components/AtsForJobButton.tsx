'use client'

import { useRouter } from 'next/navigation'
import { canTestAts, openAtsForJob } from '@/lib/cv-link'
import type { PageJob } from '@/lib/jobs-server'

// « Tester mon CV sur cette offre » : ouvre l'outil Score ATS avec l'annonce déjà remplie
export default function AtsForJobButton({ job }: { job: PageJob }) {
  const router = useRouter()
  if (!canTestAts(job)) return null
  return (
    <button
      type="button"
      onClick={() => openAtsForJob(job, 'page_metier', url => router.push(url))}
      className="mt-1 inline-flex min-h-[44px] w-full items-center justify-center text-sm font-medium text-[#0071e3] hover:underline sm:w-auto"
    >
      Tester mon CV, sans inscription →
    </button>
  )
}
