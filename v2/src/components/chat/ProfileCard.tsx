"use client";

export function ProfileCard() {
  return (
    <div className="pt-12 pb-4">
      <div className="relative mx-auto w-full max-w-[300px] rounded-[24px] border border-white/[0.08] bg-[#14171D]/75 px-5 pt-10 pb-4 text-center shadow-[0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur-md">
        <img
          src="/images/luke.png"
          alt="Luke Willis"
          className="absolute -top-8 left-1/2 h-16 w-16 -translate-x-1/2 rounded-full object-cover shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
        />
        <h1 className="text-[15px] font-semibold tracking-tight text-[#F3F4F6]">
          Luke Willis
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-[#8E95A2]">
          Builder, engineer, and technical advisor in Seattle.
        </p>
      </div>
    </div>
  );
}
