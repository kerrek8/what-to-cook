package storage

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	_ "golang.org/x/image/webp"
	"image"
	_ "image/gif"
	"image/jpeg"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"math"
	"os"
	"path/filepath"
	"strings"
)

type Storage interface {
	Save(ctx context.Context, relativePath string, data []byte) (string, error)
	GetURL(relativePath string) string
	Delete(ctx context.Context, relativePath string) error
}

type LocalStorage struct {
	baseDir string
	baseURL string
}

func NewLocalStorage(baseDir, baseURL string) *LocalStorage {
	cleanDir := filepath.Clean(baseDir)
	cleanURL := strings.TrimRight(baseURL, "/")
	if cleanURL == "" {
		cleanURL = "/uploads"
	}
	return &LocalStorage{
		baseDir: cleanDir,
		baseURL: cleanURL,
	}
}

func (s *LocalStorage) Save(ctx context.Context, relativePath string, data []byte) (string, error) {
	cleanRel := filepath.Clean(filepath.ToSlash(relativePath))
	if strings.HasPrefix(cleanRel, "..") || strings.HasPrefix(cleanRel, "/") {
		return "", errors.New("invalid relative path")
	}

	fullPath := filepath.Join(s.baseDir, filepath.FromSlash(cleanRel))
	dir := filepath.Dir(fullPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return "", fmt.Errorf("failed to create directory: %w", err)
	}

	if err := os.WriteFile(fullPath, data, 0644); err != nil {
		return "", fmt.Errorf("failed to write file: %w", err)
	}

	return s.GetURL(cleanRel), nil
}

func (s *LocalStorage) Delete(ctx context.Context, relativePath string) error {
	cleanRel := filepath.Clean(filepath.ToSlash(relativePath))
	if strings.HasPrefix(cleanRel, "..") || strings.HasPrefix(cleanRel, "/") {
		return errors.New("invalid relative path")
	}

	fullPath := filepath.Join(s.baseDir, filepath.FromSlash(cleanRel))
	if err := os.Remove(fullPath); err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("failed to delete file: %w", err)
	}
	return nil
}

func (s *LocalStorage) GetURL(relativePath string) string {
	cleanRel := strings.TrimLeft(filepath.ToSlash(relativePath), "/")
	return fmt.Sprintf("%s/%s", s.baseURL, cleanRel)
}

func OptimizeAvatarImage(src io.Reader) ([]byte, error) {
	if src == nil {
		return nil, errors.New("empty reader")
	}

	img, _, err := image.Decode(src)
	if err != nil {
		return nil, fmt.Errorf("failed to decode image: %w", err)
	}

	bounds := img.Bounds()
	if bounds.Dx() <= 0 || bounds.Dy() <= 0 {
		return nil, errors.New("invalid image dimensions")
	}

	targetSize := 256
	resized := cropAndResizeBilinearSquare(img, targetSize)

	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, resized, &jpeg.Options{Quality: 80}); err != nil {
		return nil, fmt.Errorf("failed to encode jpeg: %w", err)
	}

	return buf.Bytes(), nil
}

func cropAndResizeBilinearSquare(src image.Image, target int) *image.RGBA {
	bounds := src.Bounds()
	srcW := bounds.Dx()
	srcH := bounds.Dy()

	side := srcW
	if srcH < side {
		side = srcH
	}

	startX := bounds.Min.X + (srcW-side)/2
	startY := bounds.Min.Y + (srcH-side)/2

	dst := image.NewRGBA(image.Rect(0, 0, target, target))
	if target <= 1 || side <= 1 {
		for y := 0; y < target; y++ {
			for x := 0; x < target; x++ {
				dst.Set(x, y, src.At(startX, startY))
			}
		}
		return dst
	}

	xRatio := float64(side-1) / float64(target)
	yRatio := float64(side-1) / float64(target)

	for y := 0; y < target; y++ {
		srcY := float64(y) * yRatio
		yLow := int(math.Floor(srcY))
		yHigh := int(math.Ceil(srcY))
		if yHigh >= side {
			yHigh = side - 1
		}
		yWeight := srcY - float64(yLow)

		for x := 0; x < target; x++ {
			srcX := float64(x) * xRatio
			xLow := int(math.Floor(srcX))
			xHigh := int(math.Ceil(srcX))
			if xHigh >= side {
				xHigh = side - 1
			}
			xWeight := srcX - float64(xLow)

			c00 := src.At(startX+xLow, startY+yLow)
			c10 := src.At(startX+xHigh, startY+yLow)
			c01 := src.At(startX+xLow, startY+yHigh)
			c11 := src.At(startX+xHigh, startY+yHigh)

			r00, g00, b00, a00 := c00.RGBA()
			r10, g10, b10, a10 := c10.RGBA()
			r01, g01, b01, a01 := c01.RGBA()
			r11, g11, b11, a11 := c11.RGBA()

			topR := float64(r00)*(1-xWeight) + float64(r10)*xWeight
			topG := float64(g00)*(1-xWeight) + float64(g10)*xWeight
			topB := float64(b00)*(1-xWeight) + float64(b10)*xWeight
			topA := float64(a00)*(1-xWeight) + float64(a10)*xWeight

			botR := float64(r01)*(1-xWeight) + float64(r11)*xWeight
			botG := float64(g01)*(1-xWeight) + float64(g11)*xWeight
			botB := float64(b01)*(1-xWeight) + float64(b11)*xWeight
			botA := float64(a01)*(1-xWeight) + float64(a11)*xWeight

			finalR := uint8((topR*(1-yWeight) + botR*yWeight) / 257)
			finalG := uint8((topG*(1-yWeight) + botG*yWeight) / 257)
			finalB := uint8((topB*(1-yWeight) + botB*yWeight) / 257)
			finalA := uint8((topA*(1-yWeight) + botA*yWeight) / 257)

			offset := (y*target + x) * 4
			dst.Pix[offset] = finalR
			dst.Pix[offset+1] = finalG
			dst.Pix[offset+2] = finalB
			dst.Pix[offset+3] = finalA
		}
	}

	return dst
}

func OptimizeRecipeImage(raw []byte) ([]byte, error) {
	if len(raw) == 0 {
		return nil, errors.New("empty image data")
	}

	src, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, fmt.Errorf("failed to decode image: %w", err)
	}

	targetSize := 512
	resized := resizeBilinearSquare(src, targetSize)

	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, resized, &jpeg.Options{Quality: 75}); err != nil {
		return nil, fmt.Errorf("failed to encode jpeg: %w", err)
	}

	return buf.Bytes(), nil
}

func OptimizePersonalRecipeImage(raw []byte) ([]byte, error) {
	if len(raw) == 0 {
		return nil, errors.New("empty image data")
	}

	config, format, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return nil, fmt.Errorf("invalid image: %w", err)
	}
	if format != "jpeg" && format != "png" && format != "webp" {
		return nil, errors.New("image must be JPEG, PNG, or WebP")
	}
	if config.Width <= 0 || config.Height <= 0 ||
		uint64(config.Width)*uint64(config.Height) > 24_000_000 {
		return nil, errors.New("image dimensions exceed limit")
	}

	source, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, fmt.Errorf("invalid image: %w", err)
	}
	optimized := cropAndResizeBilinearSquare(source, 512)
	var buffer bytes.Buffer
	if err := jpeg.Encode(&buffer, optimized, &jpeg.Options{Quality: 80}); err != nil {
		return nil, fmt.Errorf("encode image: %w", err)
	}
	return buffer.Bytes(), nil
}

func resizeBilinearSquare(src image.Image, target int) *image.RGBA {
	bounds := src.Bounds()
	srcW := bounds.Dx()
	srcH := bounds.Dy()
	dst := image.NewRGBA(image.Rect(0, 0, target, target))

	xRatio := float64(srcW-1) / float64(target)
	yRatio := float64(srcH-1) / float64(target)

	for y := 0; y < target; y++ {
		srcY := float64(y) * yRatio
		yLow := int(math.Floor(srcY))
		yHigh := int(math.Ceil(srcY))
		yWeight := srcY - float64(yLow)

		for x := 0; x < target; x++ {
			srcX := float64(x) * xRatio
			xLow := int(math.Floor(srcX))
			xHigh := int(math.Ceil(srcX))
			xWeight := srcX - float64(xLow)

			c00 := src.At(bounds.Min.X+xLow, bounds.Min.Y+yLow)
			c10 := src.At(bounds.Min.X+xHigh, bounds.Min.Y+yLow)
			c01 := src.At(bounds.Min.X+xLow, bounds.Min.Y+yHigh)
			c11 := src.At(bounds.Min.X+xHigh, bounds.Min.Y+yHigh)

			r00, g00, b00, a00 := c00.RGBA()
			r10, g10, b10, a10 := c10.RGBA()
			r01, g01, b01, a01 := c01.RGBA()
			r11, g11, b11, a11 := c11.RGBA()

			topR := float64(r00)*(1-xWeight) + float64(r10)*xWeight
			topG := float64(g00)*(1-xWeight) + float64(g10)*xWeight
			topB := float64(b00)*(1-xWeight) + float64(b10)*xWeight
			topA := float64(a00)*(1-xWeight) + float64(a10)*xWeight

			botR := float64(r01)*(1-xWeight) + float64(r11)*xWeight
			botG := float64(g01)*(1-xWeight) + float64(g11)*xWeight
			botB := float64(b01)*(1-xWeight) + float64(b11)*xWeight
			botA := float64(a01)*(1-xWeight) + float64(a11)*xWeight

			finalR := uint8((topR*(1-yWeight) + botR*yWeight) / 257)
			finalG := uint8((topG*(1-yWeight) + botG*yWeight) / 257)
			finalB := uint8((topB*(1-yWeight) + botB*yWeight) / 257)
			finalA := uint8((topA*(1-yWeight) + botA*yWeight) / 257)

			offset := (y*target + x) * 4
			dst.Pix[offset] = finalR
			dst.Pix[offset+1] = finalG
			dst.Pix[offset+2] = finalB
			dst.Pix[offset+3] = finalA
		}
	}

	return dst
}
