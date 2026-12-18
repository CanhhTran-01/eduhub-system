import { brandLogo, brandName } from "../../config/branding";
import "./brand.css";

export function Brand() {
  return (
    <div className="brand">
      <img className="brand-icon" src={brandLogo} alt="" />
      <b>{brandName}</b>
    </div>
  );
}

export function AcademicBrand() {
  return (
    <>
      <img src={brandLogo} alt="" />
      <span>
        <strong>{brandName}</strong>
        <b>Hệ thống quản lý đào tạo</b>
        <small>Học vụ · Lịch học · Kết quả học tập</small>
      </span>
    </>
  );
}
