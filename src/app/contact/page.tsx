import ContentPage from "@/components/sections/ContentPage";
import ContactActions from "@/components/sections/ContactActions";

export const instant = false;

export default function ContactPage() {
  return (
    <main>
      <ContentPage
        eyebrow="Reach the shore"
        title="Contact"
        lede="Have a project that needs atmosphere and precision? Let’s talk — calm seas or storm, I’m in."
      >
        <ContactActions />
      </ContentPage>
    </main>
  );
}
