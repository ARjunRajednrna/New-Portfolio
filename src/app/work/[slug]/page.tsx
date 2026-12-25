import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ProjectPage from "@/components/sections/ProjectPage";
import { projects } from "@/data/portfolioData";

export const instant = false;

export function generateStaticParams() {
  return projects.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/work/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const project = projects.find((one) => one.slug === slug);
  if (!project) return {};
  return { title: project.title, description: project.summary };
}

export default async function WorkPage({ params }: PageProps<"/work/[slug]">) {
  const { slug } = await params;
  const project = projects.find((one) => one.slug === slug);
  if (!project) notFound();
  return <ProjectPage project={project} />;
}
