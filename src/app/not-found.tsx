import Link from "next/link";

export const metadata = {
  title: "Page Not Found | Suzzmed Healthcare",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#F8F9F6] text-[#242824] flex items-center justify-center px-4 py-16 font-sans">
      <div className="max-w-md w-full text-center space-y-6">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#104D38]">404</p>
        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">
          We couldn&apos;t find that page
        </h1>
        <p className="text-sm sm:text-base text-[#6A716B] leading-relaxed">
          The page may have moved, or the link may be out of date. Try one of the options
          below or head back to our homepage.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href="/"
            className="inline-flex items-center px-6 py-3 rounded-full bg-[#104D38] text-white text-sm font-semibold hover:bg-[#175840] transition-colors"
          >
            Back to homepage
          </Link>
          <Link
            href="/contact"
            className="inline-flex items-center px-6 py-3 rounded-full bg-white border border-black/10 text-sm font-semibold hover:bg-[#E9F1E8] transition-colors"
          >
            Contact support
          </Link>
        </div>
        <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 pt-4 text-xs text-[#6A716B]">
          <Link href="/how-it-works" className="hover:text-[#104D38] hover:underline">
            How It Works
          </Link>
          <Link href="/programs" className="hover:text-[#104D38] hover:underline">
            Programs
          </Link>
          <Link href="/shop" className="hover:text-[#104D38] hover:underline">
            Shop
          </Link>
          <Link href="/faq" className="hover:text-[#104D38] hover:underline">
            FAQ
          </Link>
        </div>
      </div>
    </div>
  );
}
