import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Leaf, Shield, Truck, Award, BookOpen, Calendar, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import ProductCard from "@/components/product/ProductCard";
import type { ProductListItem, Banner, Category, BlogPost } from "@dhanvantari/shared-types";
import { formatPrice, getImageUrl } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Pure Ayurveda, Modern Living | Dhanvantari Ayurvedic Agencies",
  description:
    "Discover authentic Ayurvedic products crafted with traditional formulations. Dhanvantari Ayurvedic Agencies — premium hair care, skin care, and wellness for modern India.",
};

const API_URL = process.env["NEXT_PUBLIC_API_URL"] ?? "http://localhost:4000/api";

// ─── Data fetching ────────────────────────────────────────────

async function getFeaturedProducts(): Promise<ProductListItem[]> {
  try {
    const res = await fetch(`${API_URL}/products/featured`, {
      next: { revalidate: 120 },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data: { products: ProductListItem[] } };
    return data.data.products;
  } catch {
    return [];
  }
}

async function getBanners(): Promise<Banner[]> {
  try {
    const res = await fetch(`${API_URL}/banners`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data: { banners: Banner[] } };
    return data.data.banners;
  } catch {
    return [];
  }
}

async function getCategories(): Promise<Category[]> {
  try {
    const res = await fetch(`${API_URL}/categories`, {
      next: { revalidate: 120 },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data: { categories: Category[] } };
    return data.data.categories;
  } catch {
    return [];
  }
}

async function getRecentPosts(): Promise<BlogPost[]> {
  try {
    const res = await fetch(`${API_URL}/posts?pageSize=3`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { data: { posts: BlogPost[] } };
    return data.data.posts;
  } catch {
    return [];
  }
}

async function getHomeSettings() {
  try {
    const res = await fetch(`${API_URL}/settings/homeSections`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { data: { value: any } };
    return data.data.value;
  } catch {
    return null;
  }
}

const DEFAULT_WHY_US = [
  {
    icon: Leaf,
    title: "100% Natural",
    description: "Formulated with authentic Ayurvedic herbs, free from harmful chemicals.",
  },
  {
    icon: Shield,
    title: "Quality Assured",
    description: "Every product is tested and manufactured under strict quality standards.",
  },
  {
    icon: Award,
    title: "Traditional Wisdom",
    description: "Centuries of Ayurvedic knowledge backed by modern manufacturing.",
  },
  {
    icon: Truck,
    title: "Fast Delivery",
    description: "Flat ₹50 delivery charge applies to every order, delivered pan-India.",
  },
];

const iconMap: Record<string, any> = {
  Leaf,
  Shield,
  Award,
  Truck,
};

// ─── Page Component ───────────────────────────────────────────
export default async function HomePage() {
  const [featuredProducts, banners, categories, recentPosts, homeSettings] = await Promise.all([
    getFeaturedProducts(),
    getBanners(),
    getCategories(),
    getRecentPosts(),
    getHomeSettings(),
  ]);

  const heroBanner = banners[0];
  const featuredHeroProduct = featuredProducts[0];
  const heroBannerImage = heroBanner?.imageUrl && !heroBanner.imageUrl.includes("placehold.co")
    ? heroBanner.imageUrl
    : null;
  const heroImageSrc = heroBannerImage ?? (
    featuredHeroProduct?.primaryImage ? getImageUrl(featuredHeroProduct.primaryImage) : null
  );

  const whyUsBadges = homeSettings?.trustBadges && homeSettings.trustBadges.length > 0
    ? homeSettings.trustBadges.map((b: any) => ({
        icon: iconMap[b.icon] || Leaf,
        title: b.title,
        description: b.description,
      }))
    : DEFAULT_WHY_US;

  const storyHeading = homeSettings?.storyHeading || "Rooted in Tradition,";
  const storyHighlight = homeSettings?.storyHighlight || "Built for Today";
  const storyDescription =
    homeSettings?.storyDescription ||
    "At Dhanvantari Ayurvedic Agencies, we combine centuries of Ayurvedic wisdom with modern quality standards to bring you authentic wellness products that truly work.";
  const storyCtaText = homeSettings?.storyCtaText || "Learn Our Story";
  const storyCtaLink = homeSettings?.storyCtaLink || "/about";

  return (
    <div className="flex flex-col">
      {/* ─── Hero Section ─────────────────────────────────────── */}
      <section
        className="relative isolate overflow-hidden bg-gradient-to-br from-[#f7f5eb] via-[#f2f5ee] to-[#e9f1e7]"
        aria-label="Hero"
      >
        <div aria-hidden="true" className="absolute -right-40 -top-40 h-[34rem] w-[34rem] rounded-full border border-brand-900/10" />
        <div aria-hidden="true" className="absolute -right-20 top-16 h-[28rem] w-[28rem] rounded-full bg-gold-500/10 blur-3xl" />

        <div className="section-container relative grid min-h-[560px] items-center gap-12 py-14 md:min-h-[640px] md:py-20 lg:grid-cols-[1.05fr_.95fr]">
          <div className="relative z-10 max-w-2xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-brand-700/15 bg-white/75 px-4 py-2 text-sm font-semibold text-brand-800 shadow-sm">
              <Leaf className="h-4 w-4 text-brand-700" aria-hidden="true" />
              <span>Ayurvedic care for everyday rituals</span>
            </div>

            <h1 className="mb-6 whitespace-pre-line font-display text-5xl font-semibold leading-[1.05] tracking-tight text-brand-950 sm:text-6xl xl:text-7xl">
              {heroBanner?.title ?? "Your daily rituals,\nrooted in Ayurveda."}
            </h1>

            <p className="mb-8 max-w-xl text-lg leading-relaxed text-brand-900/75 md:text-xl">
              {heroBanner?.subtitle ??
                "Explore thoughtful Ayurvedic care for hair, skin and everyday wellness."}
            </p>

            <div className="flex flex-wrap gap-3">
              <Link
                href={heroBanner?.linkUrl || "/shop"}
                id="hero-shop-now"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand-700 px-7 text-sm font-semibold text-white shadow-lg shadow-brand-950/15 transition duration-200 hover:-translate-y-0.5 hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
              >
                {heroBanner?.linkText || "Shop Now"}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/about"
                id="hero-our-story"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-brand-950/20 bg-white/70 px-7 text-sm font-semibold text-brand-950 transition duration-200 hover:-translate-y-0.5 hover:border-brand-700 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
              >
                Our Story
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[540px] lg:ml-auto">
            <div aria-hidden="true" className="absolute -inset-3 rotate-3 rounded-[2.5rem] bg-brand-800/5" />
            <div className="relative aspect-[4/3] overflow-hidden rounded-[2rem] border border-white/80 bg-gradient-to-br from-white via-brand-50 to-gold-50 shadow-[0_32px_80px_rgba(15,50,37,0.16)] sm:aspect-square">
              {heroImageSrc ? (
                <Image
                  src={heroImageSrc}
                  alt={heroBannerImage ? heroBanner?.title ?? "Featured Ayurvedic collection" : featuredHeroProduct?.name ?? "Ayurvedic product"}
                  fill
                  priority
                  loading="eager"
                  fetchPriority="high"
                  sizes="(max-width: 1024px) 90vw, 45vw"
                  className={heroBannerImage ? "object-cover" : "object-contain p-8 sm:p-12"}
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
                  <div aria-hidden="true" className="absolute h-[78%] w-[78%] rounded-full border border-brand-700/10" />
                  <div aria-hidden="true" className="absolute h-[58%] w-[58%] rounded-full bg-brand-700/5" />
                  <div className="relative flex h-36 w-36 items-center justify-center rounded-full bg-brand-700 text-white shadow-xl shadow-brand-950/20">
                    <Leaf className="h-20 w-20" strokeWidth={1.2} aria-hidden="true" />
                  </div>
                  <span className="absolute right-8 top-10 rounded-full border border-brand-700/10 bg-white/80 px-3 py-1.5 text-xs font-semibold text-brand-800">
                    Nature-led care
                  </span>
                </div>
              )}
              {featuredHeroProduct && !heroBannerImage && (
                <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-4 rounded-2xl border border-white/70 bg-white/90 p-4 shadow-lg backdrop-blur-sm">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-brand-700">Featured formula</p>
                    <p className="mt-1 truncate text-sm font-semibold text-brand-950">{featuredHeroProduct.name}</p>
                  </div>
                  <span className="shrink-0 text-sm font-bold text-brand-900">{formatPrice(featuredHeroProduct.price)}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ─── Why Dhanvantari (Trust Badges) ───────────────────── */}
      <section className="bg-brand-50 py-12 md:py-16" aria-labelledby="why-us-heading">
        <div className="section-container">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 md:gap-8">
            {whyUsBadges.map(({ icon: Icon, title, description }: any) => (
              <div key={title} className="flex flex-col items-center text-center gap-3">
                <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-brand-600 text-white shadow-xs">
                  <Icon className="w-6 h-6" aria-hidden="true" />
                </div>
                <h2 className="font-semibold text-sm md:text-base text-foreground">{title}</h2>
                <p className="text-xs md:text-sm text-muted-foreground leading-relaxed hidden md:block">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Categories ───────────────────────────────────────── */}
      {categories.length > 0 && (
        <section className="py-16 md:py-20" aria-labelledby="categories-heading">
          <div className="section-container">
            <div className="text-center mb-10">
              <h2 id="categories-heading" className="section-heading">
                Shop by Category
              </h2>
              <p className="section-subheading mx-auto mt-3">
                Explore our range of Ayurvedic products for every wellness need
              </p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
              {categories.slice(0, 4).map((category) => (
                <Link
                  key={category.id}
                  href={`/categories/${category.slug}`}
                  className="group relative aspect-[4/3] rounded-2xl overflow-hidden bg-muted"
                  id={`category-${category.slug}`}
                >
                  {category.imageUrl ? (
                    <Image
                      src={category.imageUrl}
                      alt={category.name}
                      fill
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                      sizes="(max-width: 768px) 50vw, 25vw"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-gradient-to-br from-brand-600 to-brand-800" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-brand-950/80 via-brand-950/20 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-4">
                    <h3 className="text-white font-semibold text-sm md:text-base">
                      {category.name.replace("[DEMO] ", "")}
                    </h3>
                    {category._count && (
                      <p className="text-brand-200 text-xs mt-1">
                        {category._count.products} products
                      </p>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ─── Featured Products ────────────────────────────────── */}
      {featuredProducts.length > 0 && (
        <section
          className="py-16 md:py-20 bg-gradient-to-b from-muted/30 to-background"
          aria-labelledby="featured-heading"
        >
          <div className="section-container">
            <div className="flex items-end justify-between mb-10">
              <div>
                <h2 id="featured-heading" className="section-heading">
                  Featured Products
                </h2>
                <p className="section-subheading mt-2">
                  Handpicked Ayurvedic essentials for your wellness journey
                </p>
              </div>
              <Link
                href="/shop"
                className="hidden md:flex items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-900 transition-colors"
              >
                View all
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6">
              {featuredProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>

            <div className="mt-8 text-center md:hidden">
              <Link href="/shop">
                <Button variant="outline" id="featured-view-all-mobile">
                  View All Products
                  <ArrowRight className="ml-2 w-4 h-4" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* ─── From the Wellness Journal (CMS Blog Spotlight) ──── */}
      {recentPosts.length > 0 && (
        <section className="py-16 md:py-20 bg-slate-50/60 border-y border-border" aria-labelledby="journal-heading">
          <div className="section-container">
            <div className="flex items-end justify-between mb-10">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand-700 bg-brand-50 border border-brand-200 px-3 py-1 rounded-full mb-3">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Vedic Knowledge Hub</span>
                </div>
                <h2 id="journal-heading" className="section-heading">
                  From the Wellness Journal
                </h2>
                <p className="section-subheading mt-2">
                  Ayurvedic guides, remedies, and dosha rituals curated by our Vaidyas
                </p>
              </div>
              <Link
                href="/blog"
                className="hidden md:flex items-center gap-1 text-sm font-semibold text-brand-700 hover:text-brand-900 transition-colors"
              >
                All Articles
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {recentPosts.map((post) => (
                <article
                  key={post.id}
                  className="group bg-white border border-border rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="relative aspect-[16/10] bg-muted overflow-hidden">
                      {post.coverImage ? (
                        <Image
                          src={post.coverImage}
                          alt={post.title}
                          fill
                          className="object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-brand-600 to-brand-800 flex items-center justify-center">
                          <Leaf className="w-8 h-8 text-white/40" />
                        </div>
                      )}
                      {post.category && (
                        <div className="absolute top-3 left-3">
                          <span className="bg-brand-950/80 backdrop-blur-sm text-white text-[10px] font-semibold px-2.5 py-0.5 rounded-full border border-white/20">
                            {post.category}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="p-5">
                      <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2 font-mono">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>
                          {new Date(post.publishedAt || post.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>

                      <h3 className="font-display font-bold text-base text-foreground group-hover:text-brand-700 transition-colors line-clamp-2 leading-snug">
                        <Link href={`/blog/${post.slug}`}>{post.title}</Link>
                      </h3>

                      {post.excerpt && (
                        <p className="mt-2 text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                          {post.excerpt}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="p-5 pt-3 border-t border-border flex items-center justify-between text-xs">
                    <Link
                      href={`/blog/${post.slug}`}
                      className="font-semibold text-brand-700 hover:underline inline-flex items-center gap-1"
                    >
                      Read Guide <ArrowRight className="w-3 h-3" />
                    </Link>
                    <span className="text-muted-foreground font-mono text-[11px] flex items-center gap-1">
                      <Clock className="w-3 h-3" /> 4 min
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ─── Brand Story Banner (Configurable in CMS Customizer) ── */}
      <section
        className="relative py-24 md:py-32 overflow-hidden bg-brand-900"
        aria-labelledby="story-heading"
      >
        <div className="absolute inset-0 opacity-10">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_50%,rgba(255,255,255,0.15)_0%,transparent_70%)]" />
        </div>
        <div className="relative section-container text-center max-w-3xl mx-auto">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-brand-700 mb-6">
            <Leaf className="w-7 h-7 text-gold-400" aria-hidden="true" />
          </div>
          <h2 id="story-heading" className="section-heading text-white mb-6">
            {storyHeading}
            <br />
            <span className="text-gold-400">{storyHighlight}</span>
          </h2>
          <p className="text-brand-200 text-lg leading-relaxed mb-8">
            {storyDescription}
          </p>
          <Link href={storyCtaLink}>
            <Button
              size="lg"
              variant="gold"
              id="story-learn-more"
            >
              {storyCtaText}
              <ArrowRight className="ml-2 w-5 h-5" aria-hidden="true" />
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
}
