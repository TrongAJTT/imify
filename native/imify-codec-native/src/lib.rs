use std::ffi::{c_char, CStr};
use std::io::Cursor;
use std::ptr;
use std::slice;

use image::codecs::jpeg::JpegEncoder;
use image::{ColorType, ImageEncoder};
use oxipng::Options as OxipngOptions;

const SUPPORTED_CODECS_CSTR: &[u8] = b"webp,png,jpg,bmp,tiff\0";

const FLAG_LOSSLESS: u32 = 1 << 0;
const FLAG_OXIPNG_STRONG: u32 = 1 << 2;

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
pub extern "C" fn imify_codec_encode_rgba(
    rgba_ptr: *const u8,
    rgba_len: usize,
    width: u32,
    height: u32,
    format_cstr: *const c_char,
    quality: i32,
    _effort: i32,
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
            let encoder = webp::Encoder::from_rgba(rgba, width, height);
            let encoded = if lossless {
                encoder.encode_lossless()
            } else {
                encoder.encode(clamped_quality as f32)
            };
            write_output(encoded.to_vec(), out_ptr, out_len)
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
}
