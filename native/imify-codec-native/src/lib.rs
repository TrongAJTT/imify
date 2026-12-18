use std::ffi::{c_char, CStr};
use std::io::Cursor;
use std::ptr;
use std::slice;
use std::sync::OnceLock;

use fast_image_resize::images::{Image, ImageRef};
use fast_image_resize::{
    create_srgb_mapper, FilterType, PixelComponentMapper, PixelType, ResizeAlg, ResizeOptions,
    Resizer,
};
use image::codecs::jpeg::JpegEncoder;
use image::{ColorType, ImageEncoder};
use oxipng::Options as OxipngOptions;

const SUPPORTED_CODECS_CSTR: &[u8] = b"webp,png,jpg,bmp,tiff\0";

const FLAG_LOSSLESS: u32 = 1 << 0;
const FLAG_OXIPNG_STRONG: u32 = 1 << 2;
const FLAG_SHARP_YUV: u32 = 1 << 3;
const FLAG_EXACT_ALPHA: u32 = 1 << 4;
const FLAG_NEAR_LOSSLESS: u32 = 1 << 5;

const RESIZE_ALG_LANCZOS3: u32 = 0;
const RESIZE_ALG_CATROM: u32 = 1;

struct WebpEffortProfile {
    method: i32,
    pass: i32,
    autofilter: i32,
    preprocessing: i32,
}

// Matches WEBP_EFFORT_PROFILES in packages/engine/src/converter/webp-encoder.ts.
fn webp_effort_profile(effort: i32) -> WebpEffortProfile {
    match effort.clamp(1, 9) {
        1 => WebpEffortProfile { method: 0, pass: 1, autofilter: 0, preprocessing: 0 },
        2 => WebpEffortProfile { method: 1, pass: 1, autofilter: 0, preprocessing: 0 },
        3 => WebpEffortProfile { method: 2, pass: 1, autofilter: 0, preprocessing: 0 },
        4 => WebpEffortProfile { method: 3, pass: 1, autofilter: 0, preprocessing: 0 },
        5 => WebpEffortProfile { method: 4, pass: 1, autofilter: 0, preprocessing: 0 },
        6 => WebpEffortProfile { method: 5, pass: 2, autofilter: 1, preprocessing: 0 },
        7 => WebpEffortProfile { method: 5, pass: 3, autofilter: 1, preprocessing: 0 },
        8 => WebpEffortProfile { method: 6, pass: 4, autofilter: 1, preprocessing: 0 },
        _ => WebpEffortProfile { method: 6, pass: 6, autofilter: 1, preprocessing: 2 },
    }
}

fn srgb_mapper() -> &'static PixelComponentMapper {
    static MAPPER: OnceLock<PixelComponentMapper> = OnceLock::new();
    MAPPER.get_or_init(create_srgb_mapper)
}

fn has_non_opaque_alpha(rgba: &[u8]) -> bool {
    rgba.chunks_exact(4).any(|px| px[3] != 255)
}

fn write_output(bytes: Vec<u8>, out_ptr: *mut *mut u8, out_len: *mut usize) -> i32 {
    if out_ptr.is_null() || out_len.is_null() || bytes.is_empty() {
        return 1;
    }
    let mut boxed = bytes.into_boxed_slice();
    let len = boxed.len();
    let ptr = boxed.as_mut_ptr();
    std::mem::forget(boxed);
    unsafe {
        *out_ptr = ptr;
        *out_len = len;
    }
    0
}

#[no_mangle]
pub extern "C" fn imify_codec_supported() -> *const c_char {
    SUPPORTED_CODECS_CSTR.as_ptr() as *const c_char
}

#[no_mangle]
pub extern "C" fn imify_codec_free(ptr_val: *mut u8, len: usize) {
    if ptr_val.is_null() || len == 0 {
        return;
    }
    unsafe {
        let _ = Box::from_raw(slice::from_raw_parts_mut(ptr_val, len));
    }
}

#[no_mangle]
pub extern "C" fn imify_codec_resize_rgba(
    rgba_ptr: *const u8,
    rgba_len: usize,
    src_width: u32,
    src_height: u32,
    dst_width: u32,
    dst_height: u32,
    algorithm: u32,
    out_ptr: *mut *mut u8,
    out_len: *mut usize,
) -> i32 {
    if rgba_ptr.is_null()
        || src_width == 0
        || src_height == 0
        || dst_width == 0
        || dst_height == 0
    {
        return 2;
    }

    let filter = match algorithm {
        RESIZE_ALG_LANCZOS3 => FilterType::Lanczos3,
        RESIZE_ALG_CATROM => FilterType::CatmullRom,
        _ => return 9,
    };

    let expected_len = match (src_width as usize)
        .checked_mul(src_height as usize)
        .and_then(|px| px.checked_mul(4))
    {
        Some(len) => len,
        None => return 3,
    };

    if rgba_len < expected_len {
        return 4;
    }

    let rgba = unsafe { slice::from_raw_parts(rgba_ptr, expected_len) };

    if src_width == dst_width && src_height == dst_height {
        return write_output(rgba.to_vec(), out_ptr, out_len);
    }

    let src_image = match ImageRef::new(src_width, src_height, rgba, PixelType::U8x4) {
        Ok(img) => img,
        Err(_) => return 5,
    };

    let has_alpha = has_non_opaque_alpha(rgba);
    let options = ResizeOptions::new()
        .resize_alg(ResizeAlg::Convolution(filter))
        .use_alpha(has_alpha);

    let mapper = srgb_mapper();
    let mut linear_src = Image::new(src_width, src_height, PixelType::U16x4);
    if mapper.forward_map(&src_image, &mut linear_src).is_err() {
        return 6;
    }

    let mut linear_dst = Image::new(dst_width, dst_height, PixelType::U16x4);
    let mut resizer = Resizer::new();
    if resizer
        .resize(&linear_src, &mut linear_dst, &options)
        .is_err()
    {
        return 7;
    }
    drop(linear_src);

    let mut dst_image = Image::new(dst_width, dst_height, PixelType::U8x4);
    if mapper.backward_map(&linear_dst, &mut dst_image).is_err() {
        return 8;
    }
    drop(linear_dst);

    write_output(dst_image.into_vec(), out_ptr, out_len)
}

#[no_mangle]
pub extern "C" fn imify_codec_encode_rgba(
    rgba_ptr: *const u8,
    rgba_len: usize,
    width: u32,
    height: u32,
    format_cstr: *const c_char,
    quality: i32,
    effort: i32,
    flags: u32,
    out_ptr: *mut *mut u8,
    out_len: *mut usize,
) -> i32 {
    if rgba_ptr.is_null() || format_cstr.is_null() || width == 0 || height == 0 {
        return 2;
    }

    let expected_len = match (width as usize)
        .checked_mul(height as usize)
        .and_then(|px| px.checked_mul(4))
    {
        Some(len) => len,
        None => return 3,
    };

    if rgba_len < expected_len {
        return 4;
    }

    let rgba = unsafe { slice::from_raw_parts(rgba_ptr, expected_len) };
    let format = unsafe { CStr::from_ptr(format_cstr) }
        .to_str()
        .unwrap_or("")
        .to_ascii_lowercase();
    let clamped_quality = quality.clamp(1, 100) as u8;
    let lossless = (flags & FLAG_LOSSLESS) != 0;

    match format.as_str() {
        "webp" => {
            let sharp_yuv = (flags & FLAG_SHARP_YUV) != 0;
            let exact_alpha = (flags & FLAG_EXACT_ALPHA) != 0;
            let near_lossless = if (flags & FLAG_NEAR_LOSSLESS) != 0 {
                ((flags >> 8) & 0xFF).min(100) as i32
            } else {
                100
            };
            let normalized_effort = if effort <= 0 { 5 } else { effort.clamp(1, 9) };
            let profile = webp_effort_profile(normalized_effort);
            let has_transparency = exact_alpha || has_non_opaque_alpha(rgba);

            let mut config = match webp::WebPConfig::new() {
                Ok(cfg) => cfg,
                Err(_) => return 5,
            };
            config.quality = clamped_quality as f32;
            config.method = profile.method;
            config.pass = profile.pass;
            config.autofilter = profile.autofilter;
            config.preprocessing = profile.preprocessing;
            config.sns_strength = 50;
            config.filter_strength = 60;
            config.filter_sharpness = 0;
            config.filter_type = 1;
            config.segments = 4;
            config.alpha_compression = if has_transparency { 1 } else { 0 };
            config.alpha_filtering = if has_transparency { 1 } else { 0 };
            config.alpha_quality = if has_transparency { 100 } else { 0 };
            config.lossless = if lossless { 1 } else { 0 };
            config.near_lossless = if lossless { near_lossless } else { 100 };
            config.exact = if exact_alpha { 1 } else { 0 };
            config.use_sharp_yuv = if sharp_yuv { 1 } else { 0 };
            config.thread_level = 1;

            let encoder = webp::Encoder::from_rgba(rgba, width, height);
            match encoder.encode_advanced(&config) {
                Ok(encoded) => write_output(encoded.to_vec(), out_ptr, out_len),
                Err(_) => 5,
            }
        }
        "png" => {
            let mut png_bytes = Vec::new();
            let encoder = image::codecs::png::PngEncoder::new(&mut png_bytes);
            if encoder
                .write_image(rgba, width, height, ColorType::Rgba8.into())
                .is_err()
            {
                return 5;
            }
            if (flags & FLAG_OXIPNG_STRONG) != 0 {
                let mut opts = OxipngOptions::from_preset(3);
                opts.force = true;
                if let Ok(optimised) = oxipng::optimize_from_memory(&png_bytes, &opts) {
                    png_bytes = optimised;
                }
            }
            write_output(png_bytes, out_ptr, out_len)
        }
        "jpg" | "jpeg" => {
            let mut rgb = Vec::with_capacity((width as usize) * (height as usize) * 3);
            for px in rgba.chunks_exact(4) {
                rgb.extend_from_slice(&px[..3]);
            }
            let mut jpeg_bytes = Vec::new();
            let mut cursor = Cursor::new(&mut jpeg_bytes);
            let encoder = JpegEncoder::new_with_quality(&mut cursor, clamped_quality);
            if encoder
                .write_image(&rgb, width, height, ColorType::Rgb8.into())
                .is_err()
            {
                return 6;
            }
            write_output(jpeg_bytes, out_ptr, out_len)
        }
        "bmp" => {
            let mut bmp_bytes = Vec::new();
            let mut cursor = Cursor::new(&mut bmp_bytes);
            let encoder = image::codecs::bmp::BmpEncoder::new(&mut cursor);
            if encoder
                .write_image(rgba, width, height, ColorType::Rgba8.into())
                .is_err()
            {
                return 7;
            }
            write_output(bmp_bytes, out_ptr, out_len)
        }
        "tiff" => {
            let mut tiff_bytes = Vec::new();
            let cursor = Cursor::new(&mut tiff_bytes);
            let encoder = image::codecs::tiff::TiffEncoder::new(cursor);
            if encoder
                .write_image(rgba, width, height, ColorType::Rgba8.into())
                .is_err()
            {
                return 8;
            }
            write_output(tiff_bytes, out_ptr, out_len)
        }
        _ => {
            if !out_ptr.is_null() {
                unsafe { *out_ptr = ptr::null_mut() };
            }
            if !out_len.is_null() {
                unsafe { *out_len = 0 };
            }
            9
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_webp_png_and_jpg() {
        let rgba = vec![56u8, 189, 248, 255].repeat(4 * 4);
        for fmt in [c"webp", c"png", c"jpg"] {
            let mut out_ptr: *mut u8 = ptr::null_mut();
            let mut out_len: usize = 0;
            let rc = imify_codec_encode_rgba(
                rgba.as_ptr(),
                rgba.len(),
                4,
                4,
                fmt.as_ptr(),
                88,
                5,
                0,
                &mut out_ptr,
                &mut out_len,
            );
            assert_eq!(rc, 0);
            assert!(!out_ptr.is_null());
            assert!(out_len > 0);
            imify_codec_free(out_ptr, out_len);
        }
    }

    #[test]
    fn encodes_webp_with_effort_profiles_and_advanced_flags() {
        let mut rgba = Vec::with_capacity(32 * 32 * 4);
        for y in 0..32u8 {
            for x in 0..32u8 {
                rgba.extend_from_slice(&[x * 7, y * 7, (x ^ y) * 7, if x % 2 == 0 { 255 } else { 180 }]);
            }
        }
        for effort in [1, 5, 7, 9] {
            let mut out_ptr: *mut u8 = ptr::null_mut();
            let mut out_len: usize = 0;
            let flags = FLAG_SHARP_YUV | FLAG_EXACT_ALPHA;
            let rc = imify_codec_encode_rgba(
                rgba.as_ptr(),
                rgba.len(),
                32,
                32,
                c"webp".as_ptr(),
                80,
                effort,
                flags,
                &mut out_ptr,
                &mut out_len,
            );
            assert_eq!(rc, 0, "effort {effort} failed");
            let bytes = unsafe { slice::from_raw_parts(out_ptr, out_len) };
            assert!(bytes.starts_with(b"RIFF"));
            imify_codec_free(out_ptr, out_len);
        }

        // Lossless + near-lossless packed in bits 8..15
        let mut out_ptr: *mut u8 = ptr::null_mut();
        let mut out_len: usize = 0;
        let flags = FLAG_LOSSLESS | FLAG_NEAR_LOSSLESS | (60u32 << 8);
        let rc = imify_codec_encode_rgba(
            rgba.as_ptr(),
            rgba.len(),
            32,
            32,
            c"webp".as_ptr(),
            80,
            7,
            flags,
            &mut out_ptr,
            &mut out_len,
        );
        assert_eq!(rc, 0);
        assert!(out_len > 0);
        imify_codec_free(out_ptr, out_len);
    }

    #[test]
    fn resizes_rgba_with_lanczos3_and_catrom() {
        let mut rgba = Vec::with_capacity(64 * 64 * 4);
        for y in 0..64u8 {
            for x in 0..64u8 {
                rgba.extend_from_slice(&[x * 4, y * 4, 200, if y < 32 { 255 } else { 128 }]);
            }
        }

        for (alg, dst_w, dst_h) in [
            (RESIZE_ALG_LANCZOS3, 16u32, 16u32),
            (RESIZE_ALG_CATROM, 48u32, 48u32),
            (RESIZE_ALG_LANCZOS3, 64u32, 64u32),
        ] {
            let mut out_ptr: *mut u8 = ptr::null_mut();
            let mut out_len: usize = 0;
            let rc = imify_codec_resize_rgba(
                rgba.as_ptr(),
                rgba.len(),
                64,
                64,
                dst_w,
                dst_h,
                alg,
                &mut out_ptr,
                &mut out_len,
            );
            assert_eq!(rc, 0);
            assert_eq!(out_len, (dst_w * dst_h * 4) as usize);
            imify_codec_free(out_ptr, out_len);
        }
    }
}
