import { Clock, MessageCircle, Phone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { HeroSlideshow } from "@/components/home/HeroSlideshow";
import { HOSPITAL } from "@/lib/constants";
import { whatsappLink } from "@/lib/whatsapp";

export function Hero() {
  return (
    <section className="relative flex flex-col overflow-hidden lg:min-h-[calc(100svh-7.5rem)] lg:flex-row lg:items-center bg-purple-dark text-white">
      <HeroSlideshow />
      <Container className="relative z-10 pb-16 pt-1 md:pb-10 lg:pointer-events-none lg:py-12">
        <div className="lg:pointer-events-auto lg:max-w-[27rem] xl:max-w-lg">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-white backdrop-blur-md">
            <Clock className="h-3.5 w-3.5 text-pink-accent" aria-hidden="true" />
            Open 24/7
          </span>

          <h1 className="mt-3 text-[2.25rem] font-semibold leading-[1.02] tracking-[-0.04em] text-white sm:text-6xl lg:mt-6 lg:text-[3.5rem] xl:text-[4.25rem]">
            24-hour hospital
            <span className="mt-2 block text-white/72">in Kuntunse Satellite.</span>
          </h1>

          <p className="mt-4 max-w-xl text-base leading-7 text-white/75 lg:mt-6 lg:text-lg lg:leading-8">
            Outpatient care, laboratory and pharmacy, day and night, near Damax 2.
            <span className="mt-2 block font-semibold text-white">{HOSPITAL.tagline.replace(/\.+$/, "")}.</span>
          </p>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap lg:mt-8">
            <Button href="/appointments" size="lg" className="shadow-[0_16px_40px_-14px_rgba(236,8,140,0.7)]">
              Book Appointment
            </Button>
            <Button
              href={`tel:${HOSPITAL.phonesTel[0]}`}
              variant="outline"
              size="lg"
              className="max-md:hidden border-white/35 bg-white/10 text-white backdrop-blur-md hover:bg-white hover:text-purple-dark"
            >
              <Phone className="h-4 w-4" aria-hidden="true" />
              Call Hospital
            </Button>
            <Button href={whatsappLink()} target="_blank" rel="noopener noreferrer" size="lg" className="max-md:hidden bg-[#25D366] text-white hover:bg-[#1ebe5b] border-transparent">
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              WhatsApp Us
            </Button>
          </div>
        </div>
      </Container>
    </section>
  );
}
