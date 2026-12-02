import { useState, useEffect, useCallback } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Header from "./Header.jsx";
import SideMenu from "./SideMenu.jsx";
import Footer from "./Footer.jsx";
import LocationModal from "./LocationModal.jsx";

export default function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  // On every page change: close the menu and jump to the top.
  useEffect(() => { closeMenu(); window.scrollTo(0, 0); }, [pathname, closeMenu]);

  return (
    <>
      <div className="ann">Free shipping above ₹999 · Cash on delivery available on selected pincodes</div>
      <Header onMenu={() => setMenuOpen(true)} />
      <SideMenu open={menuOpen} onClose={closeMenu} />
      <main><Outlet /></main> {/* the current page appears here */}
      <Footer />
      <LocationModal />
    </>
  );
}
