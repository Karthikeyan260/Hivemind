"use client";

import { ArrowLeft, Users } from "lucide-react";
import Link from "next/link";
import { RajaGame } from "@/components/games/raja-game";
import { useFetch } from "@/lib/client-api";

/** Raja Rani (Raja Rani Chor Police) against HIVEMIND's bots on this device; friends play it at game night. */
export default function RajaPage() {
  const room = useFetch<{ name: string }>("/api/games/room");
  return (
    <div className="mx-auto max-w-5xl pb-20">
      <Link href="/games" className="-ml-2 mb-2 inline-flex h-10 items-center gap-1.5 rounded-md px-2 font-mono text-[12px] uppercase tracking-wider text-soft transition-colors hover:bg-raised hover:text-data">
        <ArrowLeft size={13} /> Games
      </Link>
      <h1 className="mb-1 text-xl font-semibold">Raja Rani 👑</h1>
      <p data-game-intro className="mb-3 text-sm text-soft">
        Raja Rani Chor Police. Everyone draws a secret chit; only the Police is shown and must find the Thief. Right, everyone keeps their points; wrong, the Police and the Thief swap. 4 to 6 players: play HIVEMIND&apos;s bots here, or with friends at{" "}
        <Link href="/games/party" className="inline-flex items-center gap-1 text-data underline">
          <Users size={13} /> game night
        </Link>
        .
      </p>
      {room.data || room.error ? <RajaGame myName={room.data?.name ?? "You"} /> : <p className="text-sm text-soft">Loading…</p>}
    </div>
  );
}
