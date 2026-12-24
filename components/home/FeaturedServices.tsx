import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Button } from "@/components/ui/Button";
import { IconCircle } from "@/components/ui/Icon";
import { services } from "@/data/services";

const featuredSlugs = ["general-opd", "maternity-gynaecology", "laboratory", "pharmacy", "telemedicine"];

export function FeaturedServices() {
  const featured = featuredSlugs.flatMap((slug) => {
    const service = services.find((item) => item.slug === slug);
    return service ? [service] : [];
  });

  return (
    <section className="bg-neutral-light py-24 sm:py-32">
      <Container>
        <div className="flex flex-col items-start justify-between gap-8 sm:flex-row sm:items-end">
          <SectionHeading
            eyebrow="Essential Care"
            title="Care for everyday health and life's important moments."
            description="Five frequently needed services, with the full hospital offering always one step away."
            className="max-w-3xl"
          />
          <Button href="/services" variant="outline" className="shrink-0">
            View All Services
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="mt-12 grid gap-5 lg:grid-cols-2 lg:items-stretch">
          <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-bg-soft lg:aspect-auto">
            <Image
              src="/images/gallery/program-02.jpg"
              alt="Reception desk at Satellite General Hospital"
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
            />
          </div>
          <ul className="divide-y divide-border-default rounded-3xl border border-border-default bg-white px-4 sm:px-6">
            {featured.map((service) => (
              <li key={service.slug}>
                <Link
                  href={`/services/${service.slug}`}
                  className="group flex items-center gap-4 rounded-xl py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-deep"
                >
                  <IconCircle name={service.icon} />
                  <span className="flex-1">
                    <span className="block text-base font-semibold text-text-dark group-hover:text-purple-deep">{service.name}</span>
                    <span className="mt-1 block text-sm leading-6 text-text-body">{service.shortDescription}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-purple-deep" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  );
}
