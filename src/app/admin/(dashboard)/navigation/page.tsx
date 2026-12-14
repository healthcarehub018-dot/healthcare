import React from "react";
import { prisma } from "@/lib/db";
import {
  createNavigationItem,
  deleteNavigationItem,
  updateNavigationItem,
} from "@/actions/cms";
import { CmsForm, SaveButton } from "@/components/admin/CmsForm";
import { Plus, Trash2, Save } from "lucide-react";

export const revalidate = 0;

interface NavRowProps {
  item: {
    id: string;
    label: string;
    href: string;
    location: string;
    sortOrder: number;
    visible: boolean;
  };
}

/**
 * One editable navigation entry: label, target, order and visibility can all
 * be changed in place, and deletion is a separate form (forms cannot nest).
 * All three actions run through `src/actions/cms.ts`, which enforces the
 * session/role check, writes an audit row and purges the public ISR paths.
 */
function NavRow({ item }: NavRowProps) {
  return (
    <div className="p-3 rounded-xl bg-[#F8F9F6] border border-black/5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#6A716B]">
          {item.location} · position {item.sortOrder}
          {!item.visible && (
            <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-amber-800">
              Hidden
            </span>
          )}
        </span>
        <form action={deleteNavigationItem}>
          <input type="hidden" name="id" value={item.id} />
          <button
            type="submit"
            title="Delete link"
            className="text-red-500 hover:text-red-700 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>

      <CmsForm
        action={updateNavigationItem}
        className="space-y-2"
        successMessage="Navigation link saved"
      >
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="location" value={item.location} />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            name="label"
            defaultValue={item.label}
            aria-label="Link label"
            className="w-full px-3 py-2 rounded-lg border border-gray-200 text-xs font-bold text-[#242824] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
          />
          <input
            type="text"
            name="href"
            defaultValue={item.href}
            aria-label="Target URL"
            className="w-full px-3 py-2 rounded-lg border border-gray-200 text-[11px] font-mono text-[#6A716B] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#242824] cursor-pointer">
            <input
              type="checkbox"
              name="visible"
              value="true"
              defaultChecked={item.visible}
              className="h-3.5 w-3.5 rounded border-gray-300 text-[#104D38] focus:ring-[#104D38]"
            />
            Visible on site
          </label>

          <div className="flex items-center gap-2">
            <label
              htmlFor={`order-${item.id}`}
              className="text-[10px] font-bold uppercase tracking-wider text-[#6A716B]"
            >
              Order
            </label>
            <input
              id={`order-${item.id}`}
              type="number"
              name="sortOrder"
              defaultValue={item.sortOrder}
              className="w-16 px-2 py-1.5 rounded-lg border border-gray-200 text-xs text-[#242824] focus:outline-none focus:ring-2 focus:ring-[#104D38]"
            />
            <SaveButton className="px-3 py-1.5 rounded-lg bg-[#104D38] hover:bg-[#175840] text-white text-[11px] font-bold transition-all">
              <span className="inline-flex items-center gap-1">
                <Save className="w-3 h-3" />
                Save
              </span>
            </SaveButton>
          </div>
        </div>
      </CmsForm>
    </div>
  );
}

export default async function AdminNavigationPage() {
  const [headerNav, footerNav] = await Promise.all([
    prisma.navigationItem.findMany({
      where: { location: "HEADER" },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.navigationItem.findMany({
      where: { location: "FOOTER" },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/5">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#5C775F] block">
            SITE ARCHITECTURE
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#242824] tracking-tight">
            Navigation Menu Management
          </h1>
          <p className="text-xs sm:text-sm text-[#6A716B] mt-0.5">
            Configure header links, mobile menu targets, and footer directory items. Changes are
            published to every public page immediately.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Header Links */}
        <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-6 space-y-4">
          <h2 className="text-base font-bold text-[#242824]">
            Header Navigation Links ({headerNav.length})
          </h2>
          <div className="space-y-3">
            {headerNav.map((item) => (
              <NavRow key={item.id} item={item} />
            ))}
            {headerNav.length === 0 && (
              <p className="text-xs text-[#6A716B]">No header links yet.</p>
            )}
          </div>
        </div>

        {/* Footer Links */}
        <div className="bg-white rounded-2xl border border-black/5 shadow-sm p-6 space-y-4">
          <h2 className="text-base font-bold text-[#242824]">
            Footer Directory Links ({footerNav.length})
          </h2>
          <div className="space-y-3">
            {footerNav.map((item) => (
              <NavRow key={item.id} item={item} />
            ))}
            {footerNav.length === 0 && (
              <p className="text-xs text-[#6A716B]">No footer links yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Add Navigation Link */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 border border-black/5 shadow-sm space-y-6">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#E9F1E8] text-[#104D38] flex items-center justify-center">
            <Plus className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-[#242824]">Add Navigation Link</h3>
            <p className="text-xs text-[#6A716B]">Create a new menu entry at the end of its list</p>
          </div>
        </div>

        <CmsForm
          action={createNavigationItem}
          className="grid grid-cols-1 sm:grid-cols-3 gap-4"
          successMessage="Navigation link created"
        >
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5">
              Menu Label *
            </label>
            <input
              type="text"
              name="label"
              required
              placeholder="e.g. Clinical Research"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5">
              Target URL *
            </label>
            <input
              type="text"
              name="href"
              required
              placeholder="e.g. /programs"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#242824] mb-1.5">
              Placement
            </label>
            <select
              name="location"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#104D38]"
            >
              <option value="HEADER">HEADER Navigation</option>
              <option value="FOOTER">FOOTER Directory</option>
            </select>
          </div>

          <div className="sm:col-span-3 pt-2 flex flex-wrap items-center justify-between gap-4">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#242824]">
              <input
                type="checkbox"
                name="visible"
                value="true"
                defaultChecked
                className="h-4 w-4 rounded border-gray-300 text-[#104D38] focus:ring-[#104D38]"
              />
              Visible on site
            </label>

            <SaveButton className="px-6 py-2.5 rounded-xl bg-[#104D38] hover:bg-[#175840] text-white text-xs font-bold transition-all shadow-sm">
              <span className="inline-flex items-center gap-2">
                <Plus className="w-3.5 h-3.5" />
                Add Link
              </span>
            </SaveButton>
          </div>
        </CmsForm>
      </div>
    </div>
  );
}
