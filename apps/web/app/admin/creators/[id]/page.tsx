'use client';
import { useParams } from 'next/navigation';
import { UserProfile } from '@/components/UserProfile';
export default function CreatorProfile() { return <UserProfile id={String(useParams().id)} role="creator" />; }
