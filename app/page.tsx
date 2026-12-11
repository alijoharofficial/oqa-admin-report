import { redirect } from 'next/navigation';

/** The portal home is out of scope here; open the admin page. */
export default function Home() {
  redirect('/admin');
}
