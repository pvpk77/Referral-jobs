'use client';
import { useParams } from 'next/navigation';
import { UserProfile } from '@/components/UserProfile';
export default function BrandProfile() { return <UserProfile id={String(useParams().id)} role="brand" />; }
