import React from "react";
import { Header } from "@/components/marketing/Header";
import { Footer } from "@/components/marketing/Footer";
import { CartProvider } from "@/components/shop/CartProvider";
import { CartDrawer } from "@/components/shop/CartDrawer";
import { MobileCartBar } from "@/components/shop/MobileCartBar";
import { CartLink } from "@/components/shop/CartLink";
import { AccountLink } from "@/components/shop/AccountLink";
import { ShopSubnav } from "@/components/shop/ShopSubnav";
import { getSiteSettings, getNavigation } from "@/lib/data";

/**
 * Shared chrome for every storefront route (/shop, /cart, /checkout,
 * /account). Uses the existing marketing Header + Footer unchanged — shop
 * nav items come from the CMS (NavigationItem) and the cart/account links
 * are passed through the Header's additive `trailing` props.
 */
export default async function StoreLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [settings, headerNav, footerNav] = await Promise.all([
    getSiteSettings(),
    getNavigation("HEADER"),
    getNavigation("FOOTER"),
  ]);

  const navItems = headerNav.map((item) => ({
    label: item.label,
    href: item.href,
    external: item.external,
  }));

  return (
    <CartProvider>
      <div className="min-h-screen bg-[#F8F9F6] text-[#242824] flex flex-col font-sans">
        <Header
          navItems={navItems}
          siteName={settings.site_name}
          ctaLabel={settings.header_cta_label || "Get Started"}
          ctaHref={settings.header_cta_link || "/assessment"}
          transparentOnHero={false}
          trailing={
            <span className="flex items-center gap-1">
              <AccountLink />
              <CartLink />
            </span>
          }
          trailingMobileBar={
            <>
              <AccountLink className="w-10 h-10 rounded-full bg-white border border-black/10 shadow-sm flex items-center justify-center text-[#242824] hover:bg-[#E9F1E8] transition-colors" />
              <CartLink className="relative w-10 h-10 rounded-full bg-white border border-black/10 shadow-sm flex items-center justify-center text-[#242824] hover:bg-[#E9F1E8] transition-colors" />
            </>
          }
          trailingMobile={
            <>
              <AccountLink className="w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/10" />
              <CartLink className="relative w-10 h-10 rounded-full flex items-center justify-center text-white hover:bg-white/10 [&_span]:bg-white [&_span]:text-[#104D38]" />
            </>
          }
        />
        <ShopSubnav />
        <main className="flex-1 flex flex-col">{children}</main>
        <Footer settings={settings} footerNav={footerNav} />
        <MobileCartBar />
        <CartDrawer />
      </div>
    </CartProvider>
  );
}
